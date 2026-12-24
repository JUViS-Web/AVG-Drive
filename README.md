# AVG Drive

Digitaler Fahrer-Onboardcomputer der Ammerländer Verkehrsgesellschaft für Bus und Straßenbahn.

## Technische Grundlage
- HTML, CSS und JavaScript als GitHub-Pages-PWA
- Gemeinsames Supabase-Projekt mit AVG Manager
- Anmeldung über Supabase Auth mit dem AVG-Konto
- IVU-orientierte dunkle Fahreroberfläche
- Eigenständige Simulationsuhr (geplant: Faktor 2)

## Aktueller Stand
Die erste Ausbaustufe enthält die Anmeldemaske, die Verbindung zur AVG-Datenbank, die Authentifizierung über das AVG-Konto sowie PWA-Grunddateien.

Fahrerprofile, Fahrzeugzuordnung, Umlauf-/Fahrtauswahl und der simulierte Fahrbetrieb werden in den nächsten Ausbaustufen ergänzt.

## Sicherheit
Im Browser wird ausschließlich der öffentliche Supabase Publishable Key verwendet. Ein Service-Role-Key gehört niemals in das Frontend. Datenbankzugriffe müssen über Supabase Row Level Security abgesichert sein.
