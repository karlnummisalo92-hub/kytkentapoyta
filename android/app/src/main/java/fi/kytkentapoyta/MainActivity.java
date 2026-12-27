package fi.kytkentapoyta;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Map;

/** Shows the web app from the files inside the APK, and does the two things a web view cannot: save a file and share text. */
public class MainActivity extends Activity {
    // An address that Google has reserved for files inside an app. Nothing is loaded from the network.
    private static final String HOST = "appassets.androidplatform.net";
    private static final int SAVE = 1, OPEN = 2;
    private static final Map<String, String> TYPES = Map.of("html", "text/html", "css", "text/css", "js", "text/javascript", "json", "application/json", "png", "image/png");

    private WebView web;
    private long opened;
    private String toSave;
    private ValueCallback<Uri[]> toOpen;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        opened = SystemClock.elapsedRealtime();
        web = new WebView(this);
        setContentView(web);
        web.setBackgroundColor(getColor(R.color.mat));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true); // the projects are kept here
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.addJavascriptInterface(new Bridge(), "AndroidApp");
        web.setWebViewClient(new Files());
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams params) {
                if (toOpen != null) toOpen.onReceiveValue(null);
                toOpen = done;
                // every file type: Android often does not recognise .json files that came by mail or USB
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                if (!start(i, OPEN)) { toOpen = null; return false; }
                return true;
            }
        });
        web.loadUrl("https://" + HOST + "/index.html");
    }

    private class Files extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            String path = u.getPath() == null ? "" : u.getPath();
            if (HOST.equals(u.getHost())) try {
                String type = TYPES.get(path.substring(path.lastIndexOf('.') + 1));
                return new WebResourceResponse(type, "utf-8", getAssets().open("www" + path));
            } catch (IOException e) { /* not one of our files */ }
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", Map.of(), new ByteArrayInputStream(new byte[0]));
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !HOST.equals(r.getUrl().getHost()); }

        /** Android may end the process that draws the page, for example when memory runs out. Without this the whole app would crash. */
        @Override
        public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            ((ViewGroup) v.getParent()).removeView(v);
            // the projects are already saved, so open the page again; but do not go round in circles if it stops at once
            if (SystemClock.elapsedRealtime() - opened > 10_000) recreate();
            else { say("Sovellus ei auennut. Päivitä Android System WebView Play Kaupasta."); finish(); }
            return true;
        }
    }

    /** Called from js/transfer.js. These run on the web view's own thread. */
    private class Bridge {
        @JavascriptInterface
        public void saveFile(String name, String type, String text) {
            runOnUiThread(() -> {
                toSave = text;
                start(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(type).putExtra(Intent.EXTRA_TITLE, name), SAVE);
            });
        }

        @JavascriptInterface
        public void shareText(String title, String text) {
            runOnUiThread(() -> start(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_SUBJECT, title).putExtra(Intent.EXTRA_TEXT, text), title), 0));
        }
    }

    private boolean start(Intent i, int code) {
        try {
            if (code == 0) startActivity(i); else startActivityForResult(i, code);
            return true;
        } catch (ActivityNotFoundException e) { say("Laitteessa ei ole sovellusta, joka osaisi tämän."); return false; }
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == OPEN && toOpen != null) {
            toOpen.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
            toOpen = null;
        }
        if (code == SAVE && result == RESULT_OK && data != null && data.getData() != null) {
            // Android may have closed the app while the save window was open; then the text is gone
            if (toSave == null) { say("Tallennus keskeytyi. Vie tiedosto uudelleen."); return; }
            try (OutputStream out = getContentResolver().openOutputStream(data.getData(), "wt")) {
                out.write(toSave.getBytes(StandardCharsets.UTF_8));
                say("Projektit tallennettu tiedostoon.");
            } catch (Exception e) { say("Tallennus epäonnistui: " + e.getMessage()); }
            toSave = null;
        }
    }

    private void say(String text) { Toast.makeText(this, text, Toast.LENGTH_LONG).show(); }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("!!(window.appBack && window.appBack())", closed -> { if (!"true".equals(closed)) moveTaskToBack(true); });
    }

    @Override
    protected void onDestroy() { web.destroy(); super.onDestroy(); }
}
