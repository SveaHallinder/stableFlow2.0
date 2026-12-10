# StableFlow: medlemsåtgärder, chatt och rätt häst i rätt stall

Lokalt implementerat och provat på http://localhost:8081 ovanpå föregående omgångs osparade ändringar vid `677dcc0`. Den här omgången är inte publicerad. Ingen ny dependency, schemaändring eller extern konfiguration ingår.

## Förbättringar

- **Medlemmar:** borttagning från profilen kräver bekräftelse. Avbryt behåller medlemmen. Dubbeltryck och sena svar efter byte av medlem, stall eller konto kan inte utföra åtgärden i fel vy.
- **Chatta:** knappen visar vänteläge, förhindrar dubbeltryck och erbjuder återförsök vid fel. Egen medlemsprofil saknar självchatt; dataåtgärden avvisar också den vägen före någon skrivning.
- **Blockering:** blockerad privatchatt visar en förklaring och vägen tillbaka. Historik, meddelandefält och läskvitton döljs. En misslyckad blockering återställer bara den berörda personen och behåller andra bekräftade blockeringar. Sena svar från ett tidigare konto ignoreras.
- **Chatt efter kontobyte:** ett gammalt skickförsök kan inte lägga tillbaka innehåll eller ändra utkast, felmeddelande eller vänteläge i det nya kontot.
- **Hästar:** en direktlänk till en häst i ett annat stall visar vilket stall den tillhör. Stallbyte erbjuds bara för användarens egna medlemskap; redigering visas först i rätt stall. Äldre ansvar via hästnamn gäller bara inom samma stall och kan inte åsidosätta redan kopplade häst-ID:n.
- **Lokalt demo:** bekräftad blockering och avblockering bevaras när webbläsarhistoriken monterar om datavyn i samma dokument. En full omladdning börjar med rena demodata. Produktionsflödet för detta läser fortsatt databasen.

## Verifiering

- `node --test --test-concurrency=1 scripts/*.test.mjs`: **1 182/1 182**, inga fel eller överhoppade prov. Databasproven använder isolerade lokala PostgreSQL-databaser.
- `npm run test:e2e -- --workers=2`: **156/156**. Syntetiska konton, blockerad extern trafik, inga verkliga mejl eller chattmeddelanden.
- `npm run lint`, `node node_modules/typescript/bin/tsc --noEmit`, `npm run build:web` och `git diff --check` passerade.
- Oberoende granskning av medlems-, blockerings-, häst- och chattändringarna fann inga kvarvarande Critical/Important-fynd.
- Den nya bekräftelserutan provades både med Avbryt och med bekräftad begäran som servern avvisar för sista ägaren. Det äldre konfliktprovet accepterar nu uttryckligen bekräftelserutan innan det kontrollerar serverfelet; ingen felassertion togs bort.
- UI-provet fångade först att demoåterställning tappade blockering vid browserforward. Samma test blev grönt efter rättningen och kontrollerar även avblockering. Manuell kontroll i den lokala appfliken visade därefter blockeringsläget utan historik eller meddelandefält.
- Loggar, separat startbaslinje, diffar per fil och bilder finns under `/Users/admin/.codex/visualizations/2026/10/01/01a0f5d9-844e-7691-93a0-e2fb0bc78dff/stableflow-improvements-round2-20261030/`.

## QA: sex steg

1. Öppna http://localhost:8081/members?qaDemo=1. Detta är lokala exempeldata. Öppna QA Admin: ingen Chatta-, Blockera- eller Ta bort-åtgärd ska visas för dig själv.
2. Gå tillbaka och öppna QA Medlem. Välj Ta bort från stallet och **Avbryt** i bekräftelserutan. Profilen och medlemmen ska finnas kvar.
3. Välj Chatta. Den befintliga privata konversationen ska öppnas. Skicka inget; gå tillbaka med webbläsarens bakåtknapp.
4. Välj Blockera i profilen. Chatta ska bli avstängd med texten Blockerad. Gå framåt i webbläsaren: en förklaring ska visas, utan historik eller meddelandefält.
5. Gå tillbaka, välj Avblockera och gå framåt igen. Historik och meddelandefält ska vara tillbaka. Öppna Chatt via navigationen och kontrollera att den privata konversationen finns.
6. Öppna Hästar via navigationen och kontrollera Sagas profil. Med ett avsett testkonto i två stall: öppna en sparad hästlänk medan det andra stallet är valt. Appen ska visa rätt stall och ett uttryckligt stallbyte, utan redigeringskontroller för fel stall.

Apple-medlemskap, signerad iPhone-build, TestFlight, fysisk push och mejlleverans på publik adress är separata lanseringskrav. Den här lokala omgången verifierar inte dem. Se [föregående checkpoint](../2026-10-30-core-flow-fixes/README.md).
