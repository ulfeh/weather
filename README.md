# Väderpanel för XENEON EDGE

Lokal väderapp på svenska för högra delen av en Corsair XENEON EDGE, med **Lycksele** som standardort. En Node-server hämtar och cachar öppna datakällor och serverar ett mörkt gränssnitt utan byggsteg.

Upplägget är inspirerat av [mickes66/himla-weather](https://github.com/mickes66/himla-weather) (LGPL-3.0): samma 13 modeller, samma timförskjutning och samma SMHI-kalibrerade regntabeller. Grafik, gränssnitt och serverkod är egna. Appen anropar inte `api.himlaweather.com`.

## Köra

Kräver Node.js 20 eller nyare. Inga paket att installera.

Windows:

```powershell
.\start.ps1
```

Övriga system:

```bash
node server/index.js
```

Öppna [http://127.0.0.1:8787/](http://127.0.0.1:8787/). Första anropet tar några sekunder (prognos, SMHI-stationer, nederbörd, varningar, UV/pollen och norrsken). Därefter ligger svaren i serverns cache, och sidan uppdaterar sig själv var tolfte minut. Om en källa inte svarar visas resten ändå, med en kort rad om vad som saknas.

## XENEON EDGE och xeneon-media

Panelen är 1688×720 fysiska pixlar. I Brave med 200 % skalfaktor är viewporten **844×360 CSS-pixlar**. Huvudvyn är byggd för den ytan: ingen sid- eller höjdscroll, stora träffytor, text som går att läsa på armlängds avstånd. Samma layout skalas upp om fönstret i stället är 1688×720 (100 %).

Peka webbvyn i `xeneon-media` (eller en iframe i den högra rutan) på:

```text
http://127.0.0.1:8787/
```

Exempel om panelen är en lokal HTML-sida:

```html
<iframe
  src="http://127.0.0.1:8787/"
  title="Väder"
  style="width: 844px; height: 360px; border: 0; background: #070b10"
  scrolling="no"
></iframe>
```

Servern lyssnar på `127.0.0.1` om du inte sätter `HOST`. Orten och sparade platser ligger i webbläsarens `localStorage`.

## Väglag

Lägg en nyckel i `.env` (se `.env.example`):

```text
TRAFIKVERKET_API_KEY=din-nyckel
```

`start.ps1` läser filen. Finns nyckeln visas väglag och närmaste väderstation i detaljvyn, och en halkrad om det är besvärligt. Utan nyckel döljs väglaget helt, utan felmeddelande. Nyckeln stannar på servern.

## Vad som visas

- **Översikt** — temperatur (SMHI när mätningen är färsk, annars modellerna), känns som, vind, station och tid, 2-timmars nederbörd, aktiv SMHI-varning, åtta timmar, sju dygn, sol och norrsken.
- **Timmar** — 48 timmar med temperaturkurva, 10:e–90:e percentilen och regnrisk.
- **10 dygn** — min/max, spann för dagens högsta, nederbörd och vind.
- **Detaljer** — modellspridning, fukt, daggpunkt, UV, pollen, luft, sol, måne, norrsken och eventuellt väglag.

Klockan är 24-timmars, tidszon `Europe/Stockholm`, temperatur i °C och vind i m/s.

## Data och metod

| Källa | Användning |
| --- | --- |
| Open-Meteo | 13 modeller, 10 dygn. Medel för temperatur och vind, median för nederbörd och moln, percentilspann. |
| SMHI metobs | Närmaste aktiva station för temperatur, vind, fukt och moln. |
| SMHI varningar | Gul, orange och röd, filtrerade på ortens punkt. Meddelanden och sjövarningar visas inte. |
| MET Norway Nowcast 2.0 | Nederbörd två timmar fram. `User-Agent`, cache mot `Expires` och `If-Modified-Since`. |
| Open-Meteo Air Quality / CAMS | UV, europeiskt luftindex, pollen (al, björk, gräs, gråbo). |
| NOAA SWPC | Kp-index och en enkel norrskenschans för breddgraden. |
| Lokalt | Soluppgång, solnedgång, dagslängd (NOAA:s förenklade algoritm) och månfas. |
| Trafikverket | Väglag inom 30 km och vägväder inom 25 km, om nyckel finns. |

Nederbörd, snö, vindbyar och nederbörds-/åskdelen av väderkoden flyttas en timme, så att timme 14 betyder 14–15. Regnsannolikheten är inte andelen modeller rakt av: tabellerna (hur ofta det faktiskt regnade när en viss andel modeller sa regn) är de som kalibrerats mot SMHI i himla-weather, och de visas avrundade till tiotal procent. Dygnsregnet räknas på vaken tid, 06–20.

## Tester

```bash
npm test
```

Täcker de 13 modellerna, timförskjutningen, percentiler, regninterpolation, dygnshopvägning, varningsytor (polygon, hål, hav, utgångna, nivå) samt nowcast-texter, sol, måne, norrsken och väglagstolkning.

## Licenser

Prognos- och observationsdata: Open-Meteo, SMHI och MET Norway, alla CC BY 4.0. UV och pollen via CAMS. Norrsken från NOAA SWPC. Väglag från Trafikverket. Regntabellerna och hopvägningsreglerna är återimplementerade efter himla-weather (LGPL-3.0), `app/lib/data/blend.dart` och `open_meteo.dart`.
