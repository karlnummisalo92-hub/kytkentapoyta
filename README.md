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

## Tekstin kirjoittaminen napauttamalla

Kun "Mitä laitteen pitää tehdä" -kenttä on auki, osan tai pinnin napautus lisää sen nimen tekstiin, esimerkiksi `[LED 2]` tai `[Arduino Uno: 13]`. Kentän alla on painikkeet yleisille sanoille, levyn pinneille ja pinnien asetuksille. Nimet muuttuvat tekstissä, kun osa nimetään uudelleen.

## Koodi ja simulointi

Projektissa voi olla Arduino-koodi ("Projektin tiedot" → "Koodi"). Tekoäly voi lähettää sen suunnitelman mukana, tai sen voi liittää itse. Play-nappi ajaa koodin piirretyllä kytkennällä:

- Ledit, RGB-ledit, LED-nauhat ja LED-paneelit syttyvät, servo ja askelmoottori kääntyvät, moottori pyörii, rele vetää ja LCD-, TM1637- ja MAX7219-näytöt toimivat. Painiketta, näppäimistöä ja kaukosäädintä painetaan napauttamalla. Säätimille ja antureille on liukusäätimet.
- Alareunan aikajana kulkee ajan mukana ja näyttää, mitä koodiriviä ajetaan. Vetämällä sitä taaksepäin näkee, mitä viimeisten 20 sekunnin aikana tapahtui. Nopeutta voi muuttaa.
- Kytkennän voi simuloida myös ilman kehityslevyä ja koodia, esimerkiksi kytkimellä tai magneetilla syttyvän valon.
- Simulaattori varoittaa esimerkiksi ledistä ilman vastusta, liian suuresta virrasta ja kytkemättömästä pinnistä.

Simulaattori toimii ilman verkkoa. Se ymmärtää yleisimmän Arduino-kielen ja kirjastot Servo, Adafruit NeoPixel, FastLED (yleiset toiminnot), LiquidCrystal, LiquidCrystal_I2C, DHT, OneWire/DallasTemperature, NewPing, TM1637Display, TM1637TinyDisplay(6), LedControl, SevSeg, Keypad, IRremote, Stepper, AccelStepper, RTClib, Ds1302, MFRC522 (vain kortin tunniste) ja SD. Se ei ymmärrä luokkia, Wi-Fiä, Bluetoothia eikä muita kirjastoja, joten esimerkiksi OLED- ja TFT-näyttöjä, radioita ja I2C-antureita ei voi vielä simuloida, ja se ajaa vain yhden levyn koodin. Osat ovat yksinkertaistettuja, joten tarkista laite aina myös oikeilla osilla.

## Suunnitelma tekoälyltä sovellukseen

- **Suoraan Firebasen kautta:** projektivalikko → "Yhdistä Claudeen" → "Kopioi yhteysteksti". Liitä teksti keskusteluun. Tekoäly lukee projektien suunnitelmat ja lähettää omansa, ja sovellus kysyy, otetaanko se käyttöön. Tämä toimii puhelimellakin. Tekoäly tarvitsee pääsyn osoitteeseen `firestore.googleapis.com`. Yhteystekstillä pääsee vain suunnitelmiin, ja sen voi mitätöidä painikkeella "Katkaise yhteys".
- **Tekstinä:** projektivalikko → "Liitä Clauden suunnitelma". Liitä tekoälyn antama teksti, niin sovellus piirtää osat ja johdot. "Kopioi ohje tekoälylle" antaa ohjeen, jolla mikä tahansa tekoäly osaa kirjoittaa suunnitelman.
- **Kansion kautta:** kun tekoäly toimii samalla tietokoneella samassa kansiossa, se tallentaa suunnitelman paikkaan `to-app/<projekti>.json`. Avoinna oleva sovellus näyttää sen muutamassa sekunnissa ja kysyy, otetaanko se käyttöön.

Samanniminen projekti voidaan päivittää: osat, joiden nimi ja tyyppi eivät muutu, pysyvät paikoillaan.

## Android-sovellus

Kansiossa `android/` on kuori, joka pakkaa samat tiedostot APK:ksi. Kun selainversio muuttuu, sovellukseen tulevat samat muutokset, kun APK rakennetaan uudelleen. Sovellus ei tarvitse verkkoa eikä pyydä oikeuksia.

    cd android && gradle assembleRelease     # tulos: app/build/outputs/apk/release/

- Nosta `versionCode`-numeroa tiedostossa `android/app/build.gradle` ennen jokaista uutta APK:ta.
- Päivitys asentuu vanhan päälle vain, jos se on allekirjoitettu samalla avaimella. Avain ei ole tässä repossa. Sen paikka kerrotaan tiedostossa `android/keystore.properties` (`storeFile`, `password`, `alias`), jota git ei tallenna.
- Synkronointi ei vielä toimi sovelluksessa, koska Google ei salli kirjautumissivuaan sovelluksen sisäisessä selaimessa.

## Projektien siirto tiedostona

Projektivalikossa on "Vie tiedostoon" ja "Tuo tiedostosta". Tiedostossa ovat kaikki laitteen projektit. Jos projekti on jo laitteella, sovellus kysyy ensimmäisellä kerralla, korvataanko se. Sen jälkeen uudet tuonnit yhdistetään laitteella tehtyihin muutoksiin. "Jaa suunnitelma tekoälylle" antaa saman tekstin, jonka tietokone kirjoittaa tiedostoon `plan.md`, ja ohjeen muutosten palauttamiseen sovellukseen.

## Kansion sisältö

| Tiedosto | Mitä siinä on |
|---|---|
| `AGENTS.md` | Ohjeet mille tahansa tekoälylle. Voit muokata tätä: sovellus ei kirjoita muokattua versiota yli. |
| `CLAUDE.md` | Ohjaa Claude Coden lukemaan `AGENTS.md`:n |
| `DESIGN.md` | Ohje tekoälylle: miten suunnitelma annetaan sovellukselle. Sovellus kirjoittaa tämän. |
| `to-app/<projekti>.json` | Tekoälyn suunnitelma sovellukselle |
| `<projekti>/plan.md` | Tavoite, osat, pinnit, kytkennät ja puuttuvat tiedot. Sovellus kirjoittaa tämän aina uudelleen. |
| `<projekti>/plan.json` | Sama ohjelmille |
| `<projekti>/code/` | Tekoälyn kirjoittama koodi. Sovellus ei koske tähän. |

## Koodi

- `js/parts.js` osat ja pinnit, `js/describe.js` niiden merkitys tekoälylle
- `js/editor.js` piirtoalusta, `js/app.js` muu käyttöliittymä
- `js/write.js` tekstin kirjoitus napauttamalla, `js/tags.js` osien nimet tekstissä
- `js/design.js` tekoälyn suunnitelman luku ja osien sijoittelu
- `js/cpp.js` Arduino-koodin tulkinta, `js/circuit.js` kytkennän jännitteet ja virrat, `js/sim.js` simuloitu levy ja kirjastot, `js/simview.js` simulointi näytöllä ja aikajana
- `js/plan.js` kansioon tallennettavat tekstit, `js/folder.js` kansioon kirjoitus
- `js/store.js` projektit laitteella ja kahden version yhdistäminen, `js/sync.js` Firebase, `js/link.js` yhteys tekoälyyn Firebasen kautta, `js/transfer.js` tiedostosiirto ja jakaminen
- `sw.js` toiminta ilman verkkoa ja päivittyminen: nosta versionumeroa jokaisessa julkaisussa
