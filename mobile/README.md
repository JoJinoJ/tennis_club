# Tennis Club — prima versione Android

Questa cartella prepara un'app Android a partire dall'index.html del sito.
Il sito pubblico rimane invariato. Si usano gli stessi account, tornei e risultati Supabase:
le azioni nell'app sono reali, non un database dimostrativo.

## Prima apertura su Windows

1. Installa Node.js 24 o superiore e Android Studio stabile aggiornato
   (almeno 2026.1.4 per Capacitor 9). Completa la configurazione Standard e i download SDK.
2. Scarica l'intero repository: GitHub → Code → Download ZIP. Estrai tutto.
3. Apri la cartella `mobile`. Nella barra del percorso di Esplora file scrivi `cmd` e premi Invio.
4. Esegui:

```bat
npm ci
npm run android:open
```

Il secondo comando prepara i file, crea il progetto Android la prima volta, sincronizza i plugin
e apre Android Studio. Attendi che Gradle termini la sincronizzazione.
Se Android Studio chiede gli SDK mancanti, installali. Il progetto generato è `mobile/android`.
Se l'apertura automatica non riesce, usa Open in Android Studio e scegli quella cartella.
Non creare un progetto vuoto con New Project.

## Collegare il telefono

Abilita Opzioni sviluppatore → Debug USB, collega un cavo dati e autorizza il tuo PC sul telefono.
Seleziona il telefono nel menu dei dispositivi Android Studio e premi Run (triangolo verde).
Questo produce una versione di debug firmata automaticamente per il collaudo.
Non è ancora la versione firmata per Google Play. Serve un telefono Android 8 o successivo;
aggiorna Chrome/Android System WebView dal Play Store.

## Cosa provare

- Accesso con un account esistente e riapertura dell'app.
- Ricerca/partecipazione, creazione di un evento, anteprima e conferma calendario CP-SAT.
- Registrazione risultati, ordinamento partite, foto profilo, copia inviti e tasto Indietro.
- Rete assente e ripristinata: i dati richiedono Internet, non vengono messi in coda offline.

## Adattamenti presenti

- HTML e client Supabase inclusi nel pacchetto, senza dipendere dal CDN per caricare il login.
- CP-SAT tramite HTTP nativo con lo stesso token Supabase e gli stessi controlli del server.
  Non occorre aggiungere `https://localhost` ad ALLOWED_ORIGINS per queste richieste native.
- Gli inviti copiati puntano al sito pubblico, non all'indirizzo locale dell'app.
- Il recupero password si completa nel browser sul sito pubblico; poi si torna all'app e si accede.
- Il pulsante Indietro chiude la finestra aperta; dalla schermata principale mette l'app in secondo piano.
- Il pulsante per Web Push è nascosto nell'app Android: l'elenco delle notifiche resta disponibile.
  Le notifiche di sistema richiedono ancora Firebase/FCM e l'integrazione con l'invio lato server.

## Ancora da fare prima degli store

Notifiche push native, apertura degli inviti direttamente nell'app (Android App Links),
collaudo sul telefono, firma di rilascio, scheda Play Store e informazioni privacy.
Gli inviti restano utilizzabili tramite il sito o inserendo l'ID nell'app.
Non usare la configurazione di debug come release pubblica.

## Aggiornamenti

Mantieni una sola cartella di lavoro. Quando aggiorni il sorgente del sito esegui
`npm run android:sync` prima di Run in Android Studio. Non sovrascrivere la cartella Android
una volta iniziate personalizzazioni o configurata la firma. Esegui `npm test` dopo la sincronizzazione.
Conserva i file di firma fuori da Git e custodiscine una copia sicura quando verranno creati.

Dipendenze fissate nel package-lock.json; usare `npm ci`.
Il build si ferma se cambiano i punti del sito da adattare, per evitare una versione Android incompleta.

## Verifiche svolte

Preparazione asset, creazione/sincronizzazione del progetto Capacitor e test automatici delle
richieste CP-SAT, link pubblici, configurazione e sintassi. La compilazione Gradle e la prova
su un dispositivo Android devono essere eseguite in Android Studio: non sono state eseguite qui.
