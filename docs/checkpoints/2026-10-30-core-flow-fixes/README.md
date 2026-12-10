# StableFlow: pausad onboarding, konto och blockerade chattar

Lokala ändringar ovanpå `677dcc0`. Appen kan testas på http://localhost:8081; den här omgången har inte publicerats. Ingen dependency, schemaändring eller konfiguration i externa tjänster har ändrats.

## Rättat

- **Onboarding:** Gör senare och krysset respekterar den sparade pausen, även efter omladdning. Ägaren kan fortfarande starta onboarding igen. Konto och notisinställningar går att öppna även innan stallintroduktionen är färdig eller stalldata har laddats.
- **Utloggning:** ett serverfel visas som fel och behåller den verkliga sessionen för återförsök. Sena försök kan inte navigera över ett annat konto. Telefonens pushregistrering återställs för samma aktuella konto om utloggningen misslyckas; ett återställningsfel använder befintligt återförsök under Notiser.
- **Profil:** ett sent profilsvar kan inte ersätta ett annat kontos utkast eller visa framgång där. Samtidigt uppdaterade, orörda profilfält behålls.
- **Chatt:** en blockerad privat motpart döljs utifrån konversationens deltagare även när historiken är tom eller bara innehåller egna meddelanden. Grupper påverkas inte av det filtret.

## Verifiering

- Regressionerna reproducerades före respektive fix. Oberoende granskning fann en pushregression vid misslyckad utloggning; den rättades och granskades igen.
- `node --test --test-concurrency=1 scripts/*.test.mjs`: 1 134 passerade, 0 fel, 0 överhoppade. Lokala PostgreSQL-prov använder isolerade tillfälliga databaser.
- `npm run lint`, `node node_modules/typescript/bin/tsc --noEmit` och `npm run build:web` passerade.
- `npm run test:e2e -- --workers=2`: 153/153 UI-prov passerade. Proven använder syntetiska konton och blockerar externa anrop; inga verkliga mejl eller chattmeddelanden skickas.
- Profilen redigerades och sparades i det lokala demoläget. Därefter öppnades Idag med användarens befintliga riktiga session som en läskontroll; inga riktiga profil- eller stalluppgifter ändrades. Bilder och körloggar finns under `/Users/admin/.codex/visualizations/2026/10/01/01a0f5d9-844e-7691-93a0-e2fb0bc78dff/stableflow-readiness-20261030/`.
- Den äldre pushfixturens förväntan på falsk lokal utloggning ändrades till verifierat bibehållen session och återställd enhetsregistrering. Samtliga 33 ägarscenarier behålls och kontrollsummorna är uppdaterade.
- Konto-UI-fixturen väntar på verklig profil- och raderingsstatus innan ett lagringsfel injiceras. Ett bakgrundsanrop ska inte kunna konsumera felet avsett för säkerhetsåtgärden.

## QA: fem steg

1. Kör `npm run dev -- --web --localhost --port 8081` om servern inte redan är igång. Öppna http://localhost:8081/?qaDemo=1 för lokala exempeldata. Meny → Kontoinställningar ska öppna profilen.
2. Ändra namnet i demoläget och välj Spara ändringar. Kontrollera bekräftelsen och att Min profil visar samma namn. Demodata återställs när sidan laddas om utan sparad riktig session.
3. Med ett avsett testkonto som har ofullständig ägaronboarding: välj Gör senare, ladda om och kontrollera att Idag visas. Öppna Starta onboarding för att fortsätta. Öppna även http://localhost:8081/settings/account utan att färdigställa onboarding.
4. Med avsedda testkonton: öppna en privat chatt, blockera motparten och kontrollera att den döljs i listan även utan inkommande meddelanden. En stall- eller gruppchatt ska fortfarande kunna visas.
5. Kör `node node_modules/@playwright/test/cli.js test --config=scripts/e2e/playwright.offline.config.mjs scripts/e2e/onboarding-exit-quality.spec.mjs scripts/e2e/account-security-quality.spec.mjs` för isolerade UI-prov av båda onboarding-avsluten, återupptagning, kontosidan, utloggningsfel, omladdning, lyckat återförsök och bibehållna säkerhetsutkast. Inga riktiga konton eller lösenord används.

## Kvar före native-lansering

Apple-medlemskap, signerad iPhone-build, TestFlight-uppladdning, verklig APNs-leverans och slutförda mejlflöden på den publika adressen är separata acceptanskrav. Den här lokala granskningen verifierar inte dem. Bakgrunden finns i [TestFlight-checkpointen](../2026-10-25-testflight/README.md).
