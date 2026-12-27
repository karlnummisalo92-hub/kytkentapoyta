# Kytkentäpöytä

Suunnittele Arduino-kytkennät puhelimella tai tietokoneella. Tietokoneella sovellus tallentaa suunnitelmat kansioon, josta tekoäly (esimerkiksi Claude Code) lukee ne ja kirjoittaa koodin.

    puhelin ⇄ Firebase ⇄ sovellus auki tietokoneella → kansio → tekoäly

## Käyttöönotto

1. **Julkaisu.** GitHubissa: Settings → Pages → Deploy from a branch → `main`, kansio `/ (root)`.
2. **Firebase.** Luo oma projekti osoitteessa console.firebase.google.com.
   - Authentication: ota Google-kirjautuminen käyttöön ja lisää sivun osoite (`<tunnus>.github.io`) sallittuihin verkkotunnuksiin.
   - Firestore: luo tietokanta ja julkaise tiedoston `firestore.rules` säännöt.
   - Lisää web-sovellus ja kopioi sen asetukset tiedostoon `js/config.js`. Ne eivät ole salaisia; tiedot suojaa `firestore.rules`.
3. **Kansio.** Avaa sovellus tietokoneella Chromessa tai Edgessä, paina "Valitse tallennuskansio" ja avaa sama kansio tekoälyn työkalussa.

Puhelimella tehdyt muutokset tulevat kansioon, kun sovellus on auki tietokoneella. Ilman Firebasea sovellus toimii yhdellä laitteella.

## Kansion sisältö

| Tiedosto | Mitä siinä on |
|---|---|
| `AGENTS.md` | Ohjeet mille tahansa tekoälylle. Voit muokata tätä: sovellus ei kirjoita sitä yli. |
| `CLAUDE.md` | Ohjaa Claude Coden lukemaan `AGENTS.md`:n |
| `<projekti>/plan.md` | Tavoite, osat, pinnit, kytkennät ja puuttuvat tiedot. Sovellus kirjoittaa tämän aina uudelleen. |
| `<projekti>/plan.json` | Sama ohjelmille |
| `<projekti>/code/` | Tekoälyn kirjoittama koodi. Sovellus ei koske tähän. |

## Koodi

- `js/parts.js` osat ja pinnit, `js/describe.js` niiden merkitys tekoälylle
- `js/editor.js` piirtoalusta, `js/app.js` muu käyttöliittymä
- `js/plan.js` kansioon tallennettavat tekstit, `js/folder.js` kansioon kirjoitus
- `js/store.js` projektit laitteella ja kahden version yhdistäminen, `js/sync.js` Firebase
