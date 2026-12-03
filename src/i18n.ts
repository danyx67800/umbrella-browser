import type { LanguageCode } from '../runtime/languages.ts';

const translations: Partial<Record<LanguageCode, Record<string, string>>> = {
  en: {
    'Preferiti': 'Bookmarks', 'Cronologia': 'History', 'Download': 'Downloads', 'Impostazioni': 'Settings',
    'Estensioni': 'Extensions', 'Nuova scheda': 'New tab', 'Comprimi barra': 'Collapse sidebar',
    'Comprimi barra laterale': 'Collapse sidebar', 'Espandi barra laterale': 'Expand sidebar',
    'Cerca su DuckDuckGo o inserisci un indirizzo': 'Search DuckDuckGo or enter an address',
    'Cerca sul web...': 'Search the web...', 'Cerca': 'Search', 'Indietro': 'Back', 'Avanti': 'Forward',
    'Ricarica': 'Reload', 'Interrompi': 'Stop', 'Privacy e permessi del sito': 'Site privacy and permissions',
    'Aggiungi ai preferiti': 'Add bookmark', 'Rimuovi dai preferiti': 'Remove bookmark',
    'Passa alle schede incognito': 'Switch to private tabs', 'Torna alle schede normali': 'Return to regular tabs',
    'Nuova scheda in incognito': 'New private tab', 'Download recenti': 'Recent downloads',
    'Umbrella VPN': 'Umbrella VPN', 'Protezione annunci e tracker': 'Ad and tracker protection',
    'Modalità performance': 'Performance mode', 'Dati sul dispositivo': 'Data stays on this device',
    'CONFIGURAZIONE INIZIALE': 'GETTING STARTED', 'Importa dati': 'Import data',
    'Browser predefinito': 'Default browser', 'Tema': 'Theme', 'Porta i tuoi dati su Umbrella': 'Bring your data to Umbrella',
    'Scegli il browser predefinito': 'Choose your default browser', 'La VPN, se ti serve': 'VPN, if you need it',
    'Dai il tuo stile a Umbrella': 'Make Umbrella yours',
    'Importa i tuoi preferiti e la cronologia dai browser già presenti sul tuo PC. Puoi farlo anche in seguito dalle Impostazioni.':
      'Import bookmarks and history from browsers already on your PC. You can also do this later in Settings.',
    'Registra Umbrella tra le app browser disponibili. Windows ti chiederà di confermare la scelta: nessuna app può cambiarla al posto tuo.':
      'Register Umbrella as an available browser. Windows will ask you to confirm; apps cannot change this setting for you.',
    'Umbrella non include server VPN: usa il client ufficiale WireGuard e un profilo del tuo provider. Puoi anche saltare questo passaggio e configurarla quando vuoi.':
      'Umbrella does not include VPN servers. Use the official WireGuard client and a profile from your provider. You can skip this step and configure it later.',
    'Scegli l’aspetto dell’interfaccia e delle ricerche DuckDuckGo.': 'Choose the appearance of the interface and DuckDuckGo searches.',
    'Importa da qualsiasi browser supportato': 'Import from any supported browser',
    'Importa dati da un browser': 'Import data from a browser', 'Importa un file HTML/JSON invece': 'Import an HTML/JSON file instead',
    'Configura più tardi': 'Set up later', 'Continua': 'Continue', 'Inizia a navigare': 'Start browsing',
    'Salvataggio…': 'Saving…', 'Chiaro': 'Light', 'Scuro': 'Dark', 'Sistema': 'System',
    'Cerca nelle impostazioni': 'Search settings',
    'Profili e dati': 'Profiles and data', 'Aspetto e comportamento': 'Appearance and behavior',
    'Privacy e sicurezza': 'Privacy and security', 'Prestazioni': 'Performance',
    'All’avvio': 'On startup', "All'avvio": 'On startup', 'Informazioni': 'About',
    'Barre degli strumenti': 'Toolbars', 'Personalizzazione della Nuova scheda': 'New tab customization',
    'Colore principale di Umbrella': 'Umbrella accent color', 'Colore principale': 'Accent color',
    'Colore dell’orologio': 'Clock color', 'Prestazioni e memoria': 'Performance and memory',
    'Blocco annunci integrato': 'Built-in ad blocker', 'Popup di accesso': 'Sign-in pop-ups',
    'Dati di navigazione': 'Browsing data', 'Gestione file': 'File handling',
    'Importa o esporta i tuoi dati': 'Import or export your data', 'Apri i link con Umbrella': 'Open links with Umbrella',
    'Pulsante Nuova scheda': 'New tab button', 'Mostra o nascondi barra laterale': 'Show or hide sidebar',
    'Ricarica / interrompi': 'Reload / stop', 'Protezione annunci e tracker del sito': 'Site ad and tracker protection',
    'Lingua': 'Language',
    'Passaggio': 'Step', 'di': 'of', 'Sidebar': 'Sidebar', 'Barra degli indirizzi e ricerca': 'Address and search bar',
    'in corso': 'in progress',
    'Umbrella cerca i profili presenti sul PC: Chrome, Edge, Firefox, Brave, Opera, Opera GX, Vivaldi, Yandex, Chromium e altri profili compatibili.':
      'Umbrella searches for profiles on your PC: Chrome, Edge, Firefox, Brave, Opera, Opera GX, Vivaldi, Yandex, Chromium and other compatible profiles.',
    'Puoi trasferire preferiti e cronologia. Password, cookie e sessioni non vengono copiati.':
      'You can transfer bookmarks and history. Passwords, cookies and sessions are not copied.',
    'Bianco': 'White', 'Notte': 'Night', 'Segue Windows': 'Follows Windows',
    'Potrai cambiare queste preferenze in qualsiasi momento dalle impostazioni.': 'You can change these preferences in Settings at any time.',
    'Cerca con DuckDuckGo o inserisci un indirizzo': 'Search with DuckDuckGo or enter an address',
    'Accessi rapidi': 'Quick links', 'Aggiungi': 'Add', 'Apri personalizzazione': 'Open customization',
    'Personalizza Umbrella': 'Customize Umbrella', 'Opzioni per': 'Options for', 'Modifica': 'Edit', 'Rimuovi': 'Remove',
    'PERSONALIZZA': 'CUSTOMIZE', 'Nuovo accesso rapido': 'New quick link', 'Modifica accesso rapido': 'Edit quick link',
    'Chiudi': 'Close', 'Nome': 'Name', 'Es. Il mio sito': 'e.g. My site', 'Indirizzo web': 'Web address',
    'Annulla': 'Cancel', 'Salva modifiche': 'Save changes', 'Salva accesso': 'Save link',
    'Aspetto': 'Appearance', 'Orologio': 'Clock', 'Testo e scorciatoie': 'Text and shortcuts',
    'Icona della ricerca': 'Search icon', 'Icona della barra di ricerca': 'Search bar icon',
    'Logo Umbrella': 'Umbrella logo', 'Lente': 'Magnifying glass',
    'PERSONALIZZA UMBRELLA': 'CUSTOMIZE UMBRELLA', 'Personalizzazione Nuova scheda': 'New tab customization',
    'Cambia sfondo': 'Change wallpaper', 'Ripristina sfondo': 'Reset wallpaper',
    'Scegli cosa trasferire': 'Choose what to transfer', 'Da quale browser arrivi?': 'Which browser are you coming from?',
    'Trasferimento completato': 'Transfer complete', 'Importazione non completata': 'Import incomplete',
    'IMPORTA I TUOI DATI': 'IMPORT YOUR DATA', 'BROWSER TROVATI': 'BROWSERS FOUND',
    'Cerca cartella': 'Browse folders', 'Importa file': 'Import file', 'Profilo da importare': 'Profile to import',
    'SCEGLI I DATI DA TRASFERIRE': 'CHOOSE DATA TO TRANSFER', 'Segnalibri e cartelle salvate': 'Saved bookmarks and folders',
    'Siti visitati e date delle visite': 'Visited sites and visit dates',
    'La lettura viene eseguita localmente. Password, cookie e sessioni non vengono copiati: possono contenere credenziali protette dal sistema operativo.':
      'Reading happens locally. Passwords, cookies and sessions are not copied because they may contain credentials protected by the operating system.',
    'Importa selezionati': 'Import selected', 'Importazione…': 'Importing…', 'Fatto': 'Done',
    'Seleziona la cartella del profilo Chromium/Firefox oppure importa i preferiti da un file HTML/JSON.':
      'Select a Chromium/Firefox profile folder or import bookmarks from an HTML/JSON file.',
    'Non abbiamo trovato profili browser importabili': 'No importable browser profiles were found',
    'Il tuo browser non compare?': 'Can’t see your browser?', 'Aggiorna': 'Refresh',
    'Controllo dei profili installati…': 'Checking installed profiles…',
    'Le modifiche valgono per questa origine. Un sito già aperto potrebbe dover essere ricaricato.':
      'Changes apply to this origin. An already open site may need to be reloaded.',
    'Protezione da tracker': 'Tracker protection', 'Privacy del sito': 'Site privacy',
    'Blocco annunci e tracker': 'Ad and tracker blocking', 'Escluso per questo sito': 'Excluded for this site',
    'Attivo per questo sito': 'Active for this site', 'Blocco globale disattivato': 'Global blocking is off',
    'La modifica può richiedere il ricaricamento della pagina.': 'This change may require reloading the page.',
    'richieste bloccate': 'requests blocked', 'Nessun tracker bloccato rilevato in questa sessione.': 'No trackers blocked in this session.',
    'Conteggi temporanei e locali; non vengono inviati.': 'Counts are temporary and local; they are not sent.',
    'Permessi': 'Permissions', 'Permesso': 'Permission', 'Chiedi': 'Ask',
    'Fotocamera e microfono': 'Camera and microphone', 'Posizione': 'Location', 'Notifiche': 'Notifications',
    'Lettura appunti': 'Clipboard access', 'Dispositivi MIDI': 'MIDI devices',
    'Preparazione del browser…': 'Preparing your browser…',
    'Umbrella impiega più tempo del previsto.': 'Umbrella is taking longer than expected.',
    'Riprova': 'Try again', 'Trova nella pagina...': 'Find on page...',
    'Chiudi ricerca': 'Close search', 'Autorizzazione del sito': 'Site permission',
    'richiede il permesso:': 'requests permission for:', 'fotocamera e microfono': 'camera and microphone',
    'posizione': 'location', 'notifiche': 'notifications', 'lettura degli appunti': 'clipboard access',
    'dispositivi MIDI': 'MIDI devices', 'Blocca': 'Block', 'Consenti': 'Allow',
    'Cerca una sezione delle impostazioni': 'Search settings sections',
    'Sezioni impostazioni': 'Settings sections', 'PREFERENZE DEL BROWSER': 'BROWSER PREFERENCES',
    'Personalizza sfondo, orologio, colori e accessi rapidi. Le tue opzioni restano disponibili nell’anteprima live.':
      'Customize the wallpaper, clock, colors and quick links. Your options remain available in the live preview.',
    'Personalizza le voci della barra laterale e i pulsanti superiori.': 'Customize the sidebar items and top buttons.',
    'Filtra richieste pubblicitarie e tracker nelle pagine web.': 'Filter advertising and tracker requests on web pages.',
    'Le finestre aperte da “Accedi con Google”, Apple, Microsoft e Facebook devono restare finestre separate: una scheda non ha window.opener e il login non si completa.':
      'Windows opened by “Sign in with Google”, Apple, Microsoft and Facebook must remain separate: a tab has no window.opener and sign-in cannot complete.',
    'Gestisci cookie, cache e dati salvati dai siti web.': 'Manage cookies, cache and data saved by websites.',
    'Riduci il consumo di risorse gestendo le schede inattive.': 'Reduce resource use by managing inactive tabs.',
    'Scegli se riprendere la navigazione da dove avevi lasciato.': 'Choose whether to resume browsing where you left off.',
    'Personalizza il comportamento dei download.': 'Customize download behavior.',
    'Trasferisci preferiti e cronologia da Chrome, Edge, Firefox, Brave, Opera, Vivaldi e altri profili compatibili.':
      'Transfer bookmarks and history from Chrome, Edge, Firefox, Brave, Opera, Vivaldi and other compatible profiles.',
    'Un browser indipendente, progettato per lasciare spazio a ciò che conta.': 'An independent browser designed to make room for what matters.',
    'Disinstalla Umbrella': 'Uninstall Umbrella',
    'Cronologia dei download recenti': 'Recent downloads', 'Protezione del sito': 'Site protection',
    'Nessun download recente': 'No recent downloads', 'I file che scarichi compariranno qui con dimensione e stato.':
      'Your downloads will appear here with their size and status.',
    'Cronologia dei download completa': 'Full download history', 'Attiva il blocco annunci': 'Turn on ad blocking',
    'Disattiva il blocco annunci per tutto il browser': 'Turn off ad blocking for the entire browser',
    'Protezione disattivata': 'Protection off', 'In pausa su questo sito': 'Paused on this site',
    'Protezione attiva': 'Protection on', 'I filtri non sono stati caricati. Controlla la connessione e riprova.':
      'Filters could not be loaded. Check your connection and try again.',
    'Caricamento dei filtri in corso…': 'Loading filters…', 'Bloccati su questa pagina': 'Blocked on this page',
    'Domini connessi': 'Connected domains', 'Bloccati dall’installazione': 'Blocked since installation',
    'Riattiva su questo sito': 'Re-enable on this site', 'Disattiva su questo sito': 'Disable on this site',
    'Le eccezioni per sito non sono disponibili nelle schede private.': 'Site exceptions are unavailable in private tabs.',
    'Apri un sito per vedere e modificare la protezione.': 'Open a site to view and change protection.',
    'Ricarica la pagina': 'Reload page',
    'Disattiva modalità performance': 'Turn off performance mode', 'Attiva modalità performance': 'Turn on performance mode',
    'Scegli il tema': 'Choose a theme',
    'PRIVACY DI RETE': 'NETWORK PRIVACY', 'CONTROLLO IN CORSO': 'CHECKING',
    'Verifica della VPN…': 'Checking VPN…', 'Controllo WireGuard e dello stato del tunnel.': 'Checking WireGuard and tunnel status.',
    'NON DISPONIBILE': 'UNAVAILABLE', 'Funzione non supportata': 'Feature not supported',
    'La gestione integrata è disponibile su Windows.': 'Integrated management is available on Windows.',
    'CONNESSIONE ATTIVA': 'CONNECTED', 'La VPN è connessa': 'VPN connected',
    'WireGuard ha stabilito un handshake con il server selezionato.': 'WireGuard has completed a handshake with the selected server.',
    'SERVER NON RISPONDE': 'SERVER NOT RESPONDING', 'Connessione non riuscita': 'Connection failed',
    'Il tunnel è stato avviato, ma non riceve risposta dal server. Interrompi il tentativo e prova un altro profilo.':
      'The tunnel started but is not receiving a response from the server. Stop the attempt and try another profile.',
    'CONNESSIONE IN CORSO': 'CONNECTING', 'Avvio del tunnel…': 'Starting tunnel…',
    'Il servizio è partito; stiamo aspettando la risposta del server.': 'The service started; waiting for a response from the server.',
    'CONFIGURAZIONE NECESSARIA': 'SETUP REQUIRED', 'Installa WireGuard': 'Install WireGuard',
    'Umbrella usa il client ufficiale WireGuard per creare un tunnel VPN reale.':
      'Umbrella uses the official WireGuard client to create a real VPN tunnel.',
    'Importa un profilo VPN': 'Import a VPN profile', 'Aggiungi un file .conf WireGuard del tuo provider gratuito.':
      'Add a WireGuard .conf file from your VPN provider.',
    'NON CONNESSA': 'NOT CONNECTED', 'La connessione è inattiva': 'Connection is inactive',
    'Seleziona un profilo e avvia il tunnel WireGuard.': 'Select a profile and start the WireGuard tunnel.',
    'Non riesco a leggere lo stato della VPN. Riprova.': 'Could not read the VPN status. Try again.',
    'Non è stato possibile importare il profilo. Controlla il file .conf.':
      'Could not import the profile. Check the .conf file.',
    'Non è stato possibile avviare WireGuard. Verifica l’installazione e i permessi.':
      'Could not start WireGuard. Check the installation and permissions.',
    'Non è stato possibile disconnettere WireGuard.': 'Could not disconnect WireGuard.',
    'Non è stato possibile rimuovere il profilo.': 'Could not remove the profile.',
    'Impossibile aprire la pagina richiesta.': 'Could not open the requested page.',
    '1. Installa WireGuard per Windows': '1. Install WireGuard for Windows',
    'Umbrella usa il client ufficiale WireGuard: senza di lui il tunnel non può essere creato.':
      'Umbrella uses the official WireGuard client; the tunnel cannot be created without it.',
    'Apri wireguard.com/install': 'Open wireguard.com/install', '2. Crea un account Proton VPN Free':
      '2. Create a Proton VPN Free account', 'La registrazione è gratuita e non richiede carta di pagamento.':
      'Registration is free and does not require a payment card.',
    'Apri protonvpn.com/free-vpn': 'Open protonvpn.com/free-vpn',
    '3. Genera il file WireGuard (.conf)': '3. Generate the WireGuard (.conf) file',
    'Nell’account Proton apri Account → Download → WireGuard configuration, scegli un server del piano Free (es. Paesi Bassi), crea la configurazione e scarica il file.':
      'In your Proton account, open Account → Download → WireGuard configuration, choose a Free server, create the configuration and download the file.',
    '4. Importa il .conf in Umbrella': '4. Import the .conf into Umbrella',
    'Premi Importa configurazione in questo pannello e seleziona il file appena scaricato.':
      'Choose Import configuration in this panel and select the file you just downloaded.',
    '5. Connetti e autorizza Windows': '5. Connect and authorize Windows',
    'Seleziona il profilo e premi Connetti VPN: Windows chiederà una volta l’autorizzazione amministrativa per creare il servizio del tunnel.':
      'Select the profile and choose Connect VPN. Windows will request administrator permission once to create the tunnel service.',
    'Interruzione…': 'Disconnecting…', 'Interrompi tentativo': 'Stop attempt', 'Disconnetti VPN': 'Disconnect VPN',
    'Avvio…': 'Starting…', 'Connessione in corso…': 'Connecting…', 'Connetti VPN': 'Connect VPN',
    'Scarica WireGuard': 'Download WireGuard', 'Importa configurazione': 'Import configuration',
    'PROFILO VPN': 'VPN PROFILE', 'Scegli un server importato': 'Choose an imported server',
    'Importa un altro profilo WireGuard': 'Import another WireGuard profile',
    'Rimuovi il profilo': 'Remove profile', 'Rimuovi profilo': 'Remove profile',
    'IP pubblico': 'Public IP', 'Verifica in corso…': 'Checking…', 'Non connessa': 'Not connected',
    'Protocollo': 'Protocol', 'Non configurato': 'Not configured',
    'Crea un profilo gratuito Proton': 'Create a free Proton profile',
    'Puoi iniziare senza pagare': 'You can get started for free',
    'Proton VPN offre un piano gratuito. Crea un profilo WireGuard dal tuo account e importalo qui.':
      'Proton VPN offers a free plan. Create a WireGuard profile in your account and import it here.',
    'Apri Proton VPN Free': 'Open Proton VPN Free', 'Come attivare la VPN': 'How to set up the VPN',
    'VPN di sistema: il profilo instrada il traffico di Windows, non solo Umbrella. Nessun Kill Switch dedicato.':
      'System VPN: the profile routes Windows traffic, not only Umbrella. No dedicated kill switch.',
    'Il profilo è già importato.': 'This profile is already imported.',
    'Configurazione WireGuard importata.': 'WireGuard configuration imported.',
    'Connessione WireGuard avviata.': 'WireGuard connection started.',
    'WireGuard disconnesso.': 'WireGuard disconnected.',
    'Profilo rimosso.': 'Profile removed.',
    'Richiesta di installazione in corso…': 'Installation request in progress…',
    'Installazione dal Chrome Web Store non riuscita.': 'Chrome Web Store installation failed.',
    'Incolla il link di un’estensione del Chrome Web Store oppure il suo ID.':
      'Paste a Chrome Web Store extension link or its ID.',
    'Per questa versione sono accettate estensioni Manifest V3.':
      'Only Manifest V3 extensions are supported.',
    'Il manifest dell’estensione non contiene nome e versione validi.':
      'The extension manifest does not contain a valid name and version.',
    'Installa estensione dal Chrome Web Store': 'Install extension from Chrome Web Store',
    'Installa': 'Install',
    'L’estensione viene scaricata dal Chrome Web Store e può leggere o modificare i dati dei siti in base ai permessi richiesti. Installa solo estensioni di cui ti fidi.':
      'The extension is downloaded from the Chrome Web Store and may read or modify site data based on its requested permissions. Only install extensions you trust.',
    'Installazione non riuscita.': 'Installation failed.',
    'Umbrella risulta già il browser predefinito.': 'Umbrella is already the default browser.',
    'Nelle Impostazioni di Windows cerca Umbrella e selezionalo per HTTP e HTTPS. Poi torna qui e premi “Verifica”.':
      'In Windows Settings, find Umbrella and select it for HTTP and HTTPS. Then return here and choose “Verify”.',
    'Non è stato possibile aprire le impostazioni. Puoi cercare Umbrella manualmente nelle app predefinite.':
      'Could not open Settings. You can find Umbrella manually in the default apps list.',
    'Non è stato possibile registrare Umbrella. Prova ad aprire manualmente le app predefinite di Windows.':
      'Could not register Umbrella. Try opening the Windows default apps list manually.',
    'Perfetto: Umbrella è il browser predefinito.': 'Great: Umbrella is the default browser.',
    'Windows non ha ancora assegnato entrambi i protocolli a Umbrella. Apri le impostazioni e seleziona HTTP e HTTPS.':
      'Windows has not assigned both protocols to Umbrella yet. Open Settings and select HTTP and HTTPS.',
    'Non è stato possibile verificare lo stato del browser predefinito.':
      'Could not verify the default browser status.',
    'Non è stato possibile salvare le impostazioni. Riprova.': 'Could not save your settings. Try again.',
    'Umbrella è già predefinito': 'Umbrella is already the default',
    'I link HTTP e HTTPS del sistema vengono già aperti da Umbrella.':
      'System HTTP and HTTPS links already open in Umbrella.',
    'Faremo comparire Umbrella nella pagina delle app predefinite di Windows. Nella schermata che si apre seleziona Umbrella e assegna HTTP e HTTPS.':
      'We will open the Windows default apps page. Select Umbrella there and assign HTTP and HTTPS.',
    'Apertura…': 'Opening…', 'Apri impostazioni Windows': 'Open Windows Settings',
    'Verifica browser predefinito': 'Verify default browser',
    "Windows mantiene il controllo dell'impostazione predefinita per proteggere le tue preferenze.":
      'Windows controls the default browser setting to protect your preferences.',
    'VPN connessa': 'VPN connected', 'Aggiungi un profilo VPN': 'Add a VPN profile',
    'Serve il client WireGuard': 'WireGuard client required',
    'Il tunnel è attivo: il traffico di Windows passa dal server scelto.':
      'The tunnel is active: Windows traffic is routed through the selected server.',
    'WireGuard è installato. Scarica un file .conf dal tuo account Proton Free e importalo qui sotto.':
      'WireGuard is installed. Download a .conf file from your Proton Free account and import it below.',
    'Installa il client ufficiale WireGuard, poi crea un profilo gratuito Proton e importa il file .conf. Tre passaggi, cinque minuti.':
      'Install the official WireGuard client, create a free Proton profile and import the .conf file. Three steps, five minutes.',
    '1. Installa WireGuard': '1. Install WireGuard',
    '2. Crea il profilo Proton Free': '2. Create a Proton Free profile',
    '3. Importa il file .conf': '3. Import the .conf file',
    'Profilo Proton Free': 'Proton Free profile',
    'La VPN è di sistema: instrada tutto il traffico di Windows, non solo Umbrella, e non ha un Kill Switch dedicato.':
      'The VPN is system-wide: it routes all Windows traffic, not only Umbrella, and has no dedicated kill switch.',
    'Salta la VPN': 'Skip VPN', 'Continua senza cambiare': 'Continue without changes'
  },
  de: {
    'Preferiti': 'Lesezeichen', 'Cronologia': 'Verlauf', 'Download': 'Downloads', 'Impostazioni': 'Einstellungen',
    'Estensioni': 'Erweiterungen', 'Nuova scheda': 'Neuer Tab', 'Comprimi barra': 'Seitenleiste einklappen',
    'Comprimi barra laterale': 'Seitenleiste einklappen', 'Espandi barra laterale': 'Seitenleiste ausklappen',
    'Cerca su DuckDuckGo o inserisci un indirizzo': 'Mit DuckDuckGo suchen oder Adresse eingeben',
    'Cerca sul web...': 'Im Web suchen...', 'Cerca': 'Suchen', 'Indietro': 'Zurück', 'Avanti': 'Weiter',
    'Ricarica': 'Neu laden', 'Interrompi': 'Anhalten', 'Privacy e permessi del sito': 'Website-Datenschutz und Berechtigungen',
    'Aggiungi ai preferiti': 'Lesezeichen hinzufügen', 'Rimuovi dai preferiti': 'Lesezeichen entfernen',
    'Passa alle schede incognito': 'Zu privaten Tabs wechseln', 'Torna alle schede normali': 'Zu normalen Tabs zurückkehren',
    'Nuova scheda in incognito': 'Neuer privater Tab', 'Download recenti': 'Letzte Downloads',
    'Umbrella VPN': 'Umbrella VPN', 'Protezione annunci e tracker': 'Werbe- und Trackerschutz',
    'Modalità performance': 'Leistungsmodus', 'Dati sul dispositivo': 'Daten bleiben auf diesem Gerät',
    'CONFIGURAZIONE INIZIALE': 'ERSTEINRICHTUNG', 'Importa dati': 'Daten importieren',
    'Browser predefinito': 'Standardbrowser', 'Tema': 'Design', 'Porta i tuoi dati su Umbrella': 'Daten zu Umbrella übertragen',
    'Scegli il browser predefinito': 'Standardbrowser auswählen', 'La VPN, se ti serve': 'VPN, wenn benötigt',
    'Dai il tuo stile a Umbrella': 'Umbrella gestalten',
    'Importa i tuoi preferiti e la cronologia dai browser già presenti sul tuo PC. Puoi farlo anche in seguito dalle Impostazioni.':
      'Importiere Lesezeichen und Verlauf aus Browsern auf deinem PC. Das kannst du später in den Einstellungen nachholen.',
    'Registra Umbrella tra le app browser disponibili. Windows ti chiederà di confermare la scelta: nessuna app può cambiarla al posto tuo.':
      'Registriere Umbrella als verfügbaren Browser. Windows bittet dich um Bestätigung; Apps können diese Einstellung nicht selbst ändern.',
    'Umbrella non include server VPN: usa il client ufficiale WireGuard e un profilo del tuo provider. Puoi anche saltare questo passaggio e configurarla quando vuoi.':
      'Umbrella enthält keine VPN-Server. Verwende den offiziellen WireGuard-Client und ein Profil deines Anbieters. Du kannst diesen Schritt überspringen.',
    'Importa da qualsiasi browser supportato': 'Aus jedem unterstützten Browser importieren',
    'Importa dati da un browser': 'Daten aus einem Browser importieren',
    'Importa un file HTML/JSON invece': 'Stattdessen HTML-/JSON-Datei importieren',
    'Configura più tardi': 'Später einrichten', 'Continua': 'Weiter', 'Inizia a navigare': 'Jetzt surfen',
    'Salvataggio…': 'Speichern…', 'Chiaro': 'Hell', 'Scuro': 'Dunkel', 'Sistema': 'System',
    'Cerca nelle impostazioni': 'Einstellungen durchsuchen', 'Profili e dati': 'Profile und Daten',
    'Aspetto e comportamento': 'Darstellung und Verhalten', 'Privacy e sicurezza': 'Datenschutz und Sicherheit',
    'Prestazioni': 'Leistung', "All'avvio": 'Beim Start', 'Informazioni': 'Info',
    'Barre degli strumenti': 'Symbolleisten', 'Personalizzazione della Nuova scheda': 'Neuer-Tab-Anpassung',
    'Colore principale di Umbrella': 'Akzentfarbe von Umbrella', 'Colore principale': 'Akzentfarbe',
    'Colore dell’orologio': 'Uhrfarbe', 'Prestazioni e memoria': 'Leistung und Speicher',
    'Icona della ricerca': 'Suchsymbol', 'Icona della barra di ricerca': 'Symbol der Suchleiste',
    'Logo Umbrella': 'Umbrella-Logo', 'Lente': 'Lupe',
    'Blocco annunci integrato': 'Integrierter Werbeblocker', 'Popup di accesso': 'Anmelde-Pop-ups',
    'Dati di navigazione': 'Browserdaten', 'Gestione file': 'Dateiverwaltung',
    'Importa o esporta i tuoi dati': 'Daten importieren oder exportieren', 'Apri i link con Umbrella': 'Links mit Umbrella öffnen',
    'Lingua': 'Sprache',
    'Scegli l’aspetto dell’interfaccia e delle ricerche DuckDuckGo.': 'Lege das Erscheinungsbild der Oberfläche und der DuckDuckGo-Suche fest.',
    'Passaggio': 'Schritt', 'di': 'von', 'Umbrella è già predefinito': 'Umbrella ist bereits der Standardbrowser',
    'I link HTTP e HTTPS del sistema vengono già aperti da Umbrella.': 'Systemlinks für HTTP und HTTPS werden bereits mit Umbrella geöffnet.',
    'Faremo comparire Umbrella nella pagina delle app predefinite di Windows. Nella schermata che si apre seleziona Umbrella e assegna HTTP e HTTPS.':
      'Wir öffnen die Windows-Seite für Standard-Apps. Wähle dort Umbrella aus und ordne HTTP und HTTPS zu.',
    'Apertura…': 'Wird geöffnet…', 'Apri impostazioni Windows': 'Windows-Einstellungen öffnen',
    'Verifica browser predefinito': 'Standardbrowser überprüfen',
    "Windows mantiene il controllo dell'impostazione predefinita per proteggere le tue preferenze.":
      'Windows verwaltet die Standardbrowser-Einstellung, um deine Auswahl zu schützen.',
    'Umbrella cerca i profili presenti sul PC: Chrome, Edge, Firefox, Brave, Opera, Opera GX, Vivaldi, Yandex, Chromium e altri profili compatibili.':
      'Umbrella sucht nach Profilen auf deinem PC: Chrome, Edge, Firefox, Brave, Opera, Opera GX, Vivaldi, Yandex, Chromium und weitere kompatible Profile.',
    'Puoi trasferire preferiti e cronologia. Password, cookie e sessioni non vengono copiati.':
      'Du kannst Lesezeichen und Verlauf übertragen. Passwörter, Cookies und Sitzungen werden nicht kopiert.',
    'Bianco': 'Weiß', 'Notte': 'Nacht', 'Segue Windows': 'Wie Windows',
    'Potrai cambiare queste preferenze in qualsiasi momento dalle impostazioni.':
      'Du kannst diese Einstellungen jederzeit ändern.',
    'Umbrella risulta già il browser predefinito.': 'Umbrella ist bereits der Standardbrowser.',
    'Nelle Impostazioni di Windows cerca Umbrella e selezionalo per HTTP e HTTPS. Poi torna qui e premi “Verifica”.':
      'Suche in den Windows-Einstellungen nach Umbrella und wähle es für HTTP und HTTPS aus. Kehre dann zurück und wähle „Überprüfen“.',
    'Non è stato possibile aprire le impostazioni. Puoi cercare Umbrella manualmente nelle app predefinite.':
      'Die Einstellungen konnten nicht geöffnet werden. Du kannst Umbrella manuell unter Standard-Apps auswählen.',
    'Non è stato possibile registrare Umbrella. Prova ad aprire manualmente le app predefinite di Windows.':
      'Umbrella konnte nicht registriert werden. Öffne die Windows-Standard-Apps manuell.',
    'Perfetto: Umbrella è il browser predefinito.': 'Perfekt: Umbrella ist der Standardbrowser.',
    'Windows non ha ancora assegnato entrambi i protocolli a Umbrella. Apri le impostazioni e seleziona HTTP e HTTPS.':
      'Windows hat noch nicht beide Protokolle Umbrella zugeordnet. Öffne die Einstellungen und wähle HTTP und HTTPS aus.',
    'Non è stato possibile verificare lo stato del browser predefinito.':
      'Der Status des Standardbrowsers konnte nicht überprüft werden.',
    'Non è stato possibile salvare le impostazioni. Riprova.': 'Die Einstellungen konnten nicht gespeichert werden. Versuche es erneut.',
    'VPN connessa': 'VPN verbunden', 'Aggiungi un profilo VPN': 'VPN-Profil hinzufügen',
    'Serve il client WireGuard': 'WireGuard-Client erforderlich',
    'Il tunnel è attivo: il traffico di Windows passa dal server scelto.':
      'Der Tunnel ist aktiv: Der Windows-Datenverkehr läuft über den ausgewählten Server.',
    'WireGuard è installato. Scarica un file .conf dal tuo account Proton Free e importalo qui sotto.':
      'WireGuard ist installiert. Lade eine .conf-Datei aus deinem Proton-Free-Konto herunter und importiere sie unten.',
    'Installa il client ufficiale WireGuard, poi crea un profilo gratuito Proton e importa il file .conf. Tre passaggi, cinque minuti.':
      'Installiere den offiziellen WireGuard-Client, erstelle ein kostenloses Proton-Profil und importiere die .conf-Datei. Drei Schritte, fünf Minuten.',
    '1. Installa WireGuard': '1. WireGuard installieren', '2. Crea il profilo Proton Free': '2. Proton-Free-Profil erstellen',
    '3. Importa il file .conf': '3. .conf-Datei importieren', 'Profilo Proton Free': 'Proton-Free-Profil',
    'La VPN è di sistema: instrada tutto il traffico di Windows, non solo Umbrella, e non ha un Kill Switch dedicato.':
      'Das VPN gilt für das ganze System: Es leitet den gesamten Windows-Datenverkehr um, nicht nur Umbrella, und hat keinen eigenen Kill Switch.',
    'Salta la VPN': 'VPN überspringen', 'Continua senza cambiare': 'Ohne Änderungen fortfahren'
  },
  fr: {
    'Preferiti': 'Favoris', 'Cronologia': 'Historique', 'Download': 'Téléchargements', 'Impostazioni': 'Paramètres',
    'Estensioni': 'Extensions', 'Nuova scheda': 'Nouvel onglet', 'Comprimi barra': 'Réduire la barre latérale',
    'Comprimi barra laterale': 'Réduire la barre latérale', 'Espandi barra laterale': 'Développer la barre latérale',
    'Cerca su DuckDuckGo o inserisci un indirizzo': 'Rechercher avec DuckDuckGo ou saisir une adresse',
    'Cerca sul web...': 'Rechercher sur le Web...', 'Cerca': 'Rechercher', 'Indietro': 'Précédent', 'Avanti': 'Suivant',
    'Ricarica': 'Actualiser', 'Interrompi': 'Arrêter', 'Privacy e permessi del sito': 'Confidentialité et autorisations du site',
    'Aggiungi ai preferiti': 'Ajouter aux favoris', 'Rimuovi dai preferiti': 'Retirer des favoris',
    'Passa alle schede incognito': 'Passer aux onglets privés', 'Torna alle schede normali': 'Revenir aux onglets classiques',
    'Nuova scheda in incognito': 'Nouvel onglet privé', 'Download recenti': 'Téléchargements récents',
    'Umbrella VPN': 'Umbrella VPN', 'Protezione annunci e tracker': 'Protection contre les publicités et les traqueurs',
    'Modalità performance': 'Mode performance', 'Dati sul dispositivo': 'Données conservées sur cet appareil',
    'CONFIGURAZIONE INIZIALE': 'CONFIGURATION INITIALE', 'Importa dati': 'Importer les données',
    'Browser predefinito': 'Navigateur par défaut', 'Tema': 'Thème', 'Porta i tuoi dati su Umbrella': 'Transférer vos données vers Umbrella',
    'Scegli il browser predefinito': 'Choisir le navigateur par défaut', 'La VPN, se ti serve': 'VPN, si vous en avez besoin',
    'Dai il tuo stile a Umbrella': 'Personnaliser Umbrella',
    'Importa i tuoi preferiti e la cronologia dai browser già presenti sul tuo PC. Puoi farlo anche in seguito dalle Impostazioni.':
      'Importez les favoris et l’historique des navigateurs présents sur votre PC. Vous pourrez aussi le faire plus tard dans les paramètres.',
    'Registra Umbrella tra le app browser disponibili. Windows ti chiederà di confermare la scelta: nessuna app può cambiarla al posto tuo.':
      'Enregistrez Umbrella parmi les navigateurs disponibles. Windows vous demandera de confirmer ; aucune application ne peut le faire à votre place.',
    'Umbrella non include server VPN: usa il client ufficiale WireGuard e un profilo del tuo provider. Puoi anche saltare questo passaggio e configurarla quando vuoi.':
      'Umbrella ne fournit pas de serveurs VPN. Utilisez le client officiel WireGuard et un profil de votre fournisseur. Vous pouvez ignorer cette étape.',
    'Importa da qualsiasi browser supportato': 'Importer depuis un navigateur compatible',
    'Importa dati da un browser': 'Importer les données d’un navigateur',
    'Importa un file HTML/JSON invece': 'Importer plutôt un fichier HTML/JSON',
    'Configura più tardi': 'Configurer plus tard', 'Continua': 'Continuer', 'Inizia a navigare': 'Commencer à naviguer',
    'Salvataggio…': 'Enregistrement…', 'Chiaro': 'Clair', 'Scuro': 'Sombre', 'Sistema': 'Système',
    'Cerca nelle impostazioni': 'Rechercher dans les paramètres', 'Profili e dati': 'Profils et données',
    'Aspetto e comportamento': 'Apparence et comportement', 'Privacy e sicurezza': 'Confidentialité et sécurité',
    'Prestazioni': 'Performances', "All'avvio": 'Au démarrage', 'Informazioni': 'À propos',
    'Barre degli strumenti': 'Barres d’outils', 'Personalizzazione della Nuova scheda': 'Personnalisation du nouvel onglet',
    'Colore principale di Umbrella': 'Couleur principale d’Umbrella', 'Colore principale': 'Couleur principale',
    'Colore dell’orologio': 'Couleur de l’horloge', 'Prestazioni e memoria': 'Performances et mémoire',
    'Icona della ricerca': 'Icône de recherche', 'Icona della barra di ricerca': 'Icône de la barre de recherche',
    'Logo Umbrella': 'Logo Umbrella', 'Lente': 'Loupe',
    'Blocco annunci integrato': 'Bloqueur de publicités intégré', 'Popup di accesso': 'Fenêtres de connexion',
    'Dati di navigazione': 'Données de navigation', 'Gestione file': 'Gestion des fichiers',
    'Importa o esporta i tuoi dati': 'Importer ou exporter vos données', 'Apri i link con Umbrella': 'Ouvrir les liens avec Umbrella',
    'Lingua': 'Langue',
    'Scegli l’aspetto dell’interfaccia e delle ricerche DuckDuckGo.': 'Choisissez l’apparence de l’interface et des recherches DuckDuckGo.',
    'Passaggio': 'Étape', 'di': 'sur', 'Umbrella è già predefinito': 'Umbrella est déjà le navigateur par défaut',
    'I link HTTP e HTTPS del sistema vengono già aperti da Umbrella.': 'Les liens HTTP et HTTPS du système s’ouvrent déjà avec Umbrella.',
    'Faremo comparire Umbrella nella pagina delle app predefinite di Windows. Nella schermata che si apre seleziona Umbrella e assegna HTTP e HTTPS.':
      'La page des applications par défaut de Windows va s’ouvrir. Sélectionnez Umbrella et associez-lui HTTP et HTTPS.',
    'Apertura…': 'Ouverture…', 'Apri impostazioni Windows': 'Ouvrir les paramètres Windows',
    'Verifica browser predefinito': 'Vérifier le navigateur par défaut',
    "Windows mantiene il controllo dell'impostazione predefinita per proteggere le tue preferenze.":
      'Windows contrôle le navigateur par défaut afin de protéger vos préférences.',
    'Umbrella cerca i profili presenti sul PC: Chrome, Edge, Firefox, Brave, Opera, Opera GX, Vivaldi, Yandex, Chromium e altri profili compatibili.':
      'Umbrella recherche les profils présents sur votre PC : Chrome, Edge, Firefox, Brave, Opera, Opera GX, Vivaldi, Yandex, Chromium et d’autres profils compatibles.',
    'Puoi trasferire preferiti e cronologia. Password, cookie e sessioni non vengono copiati.':
      'Vous pouvez transférer les favoris et l’historique. Les mots de passe, cookies et sessions ne sont pas copiés.',
    'Bianco': 'Blanc', 'Notte': 'Nuit', 'Segue Windows': 'Suivre Windows',
    'Potrai cambiare queste preferenze in qualsiasi momento dalle impostazioni.':
      'Vous pourrez modifier ces préférences à tout moment dans les paramètres.',
    'Umbrella risulta già il browser predefinito.': 'Umbrella est déjà le navigateur par défaut.',
    'Nelle Impostazioni di Windows cerca Umbrella e selezionalo per HTTP e HTTPS. Poi torna qui e premi “Verifica”.':
      'Dans les paramètres Windows, recherchez Umbrella et sélectionnez-le pour HTTP et HTTPS. Revenez ensuite ici et choisissez « Vérifier ».',
    'Non è stato possibile aprire le impostazioni. Puoi cercare Umbrella manualmente nelle app predefinite.':
      'Impossible d’ouvrir les paramètres. Vous pouvez sélectionner Umbrella manuellement dans les applications par défaut.',
    'Non è stato possibile registrare Umbrella. Prova ad aprire manualmente le app predefinite di Windows.':
      'Impossible d’enregistrer Umbrella. Ouvrez manuellement les applications par défaut de Windows.',
    'Perfetto: Umbrella è il browser predefinito.': 'Parfait : Umbrella est le navigateur par défaut.',
    'Windows non ha ancora assegnato entrambi i protocolli a Umbrella. Apri le impostazioni e seleziona HTTP e HTTPS.':
      'Windows n’a pas encore associé les deux protocoles à Umbrella. Ouvrez les paramètres et sélectionnez HTTP et HTTPS.',
    'Non è stato possibile verificare lo stato del browser predefinito.':
      'Impossible de vérifier l’état du navigateur par défaut.',
    'Non è stato possibile salvare le impostazioni. Riprova.': 'Impossible d’enregistrer les paramètres. Réessayez.',
    'VPN connessa': 'VPN connectée', 'Aggiungi un profilo VPN': 'Ajouter un profil VPN',
    'Serve il client WireGuard': 'Le client WireGuard est requis',
    'Il tunnel è attivo: il traffico di Windows passa dal server scelto.':
      'Le tunnel est actif : le trafic Windows passe par le serveur sélectionné.',
    'WireGuard è installato. Scarica un file .conf dal tuo account Proton Free e importalo qui sotto.':
      'WireGuard est installé. Téléchargez un fichier .conf depuis votre compte Proton Free et importez-le ci-dessous.',
    'Installa il client ufficiale WireGuard, poi crea un profilo gratuito Proton e importa il file .conf. Tre passaggi, cinque minuti.':
      'Installez le client officiel WireGuard, créez un profil Proton gratuit et importez le fichier .conf. Trois étapes, cinq minutes.',
    '1. Installa WireGuard': '1. Installer WireGuard', '2. Crea il profilo Proton Free': '2. Créer un profil Proton Free',
    '3. Importa il file .conf': '3. Importer le fichier .conf', 'Profilo Proton Free': 'Profil Proton Free',
    'La VPN è di sistema: instrada tutto il traffico di Windows, non solo Umbrella, e non ha un Kill Switch dedicato.':
      'Le VPN concerne tout le système : elle achemine tout le trafic Windows, pas seulement Umbrella, et ne dispose pas de kill switch dédié.',
    'Salta la VPN': 'Ignorer le VPN', 'Continua senza cambiare': 'Continuer sans modifier'
  },
  es: {
    'Preferiti': 'Marcadores', 'Cronologia': 'Historial', 'Download': 'Descargas', 'Impostazioni': 'Configuración',
    'Estensioni': 'Extensiones', 'Nuova scheda': 'Nueva pestaña', 'Comprimi barra': 'Contraer barra lateral',
    'Comprimi barra laterale': 'Contraer barra lateral', 'Espandi barra laterale': 'Expandir barra lateral',
    'Cerca su DuckDuckGo o inserisci un indirizzo': 'Busca con DuckDuckGo o introduce una dirección',
    'Cerca sul web...': 'Buscar en la web...', 'Cerca': 'Buscar', 'Indietro': 'Atrás', 'Avanti': 'Adelante',
    'Ricarica': 'Recargar', 'Interrompi': 'Detener', 'Privacy e permessi del sito': 'Privacidad y permisos del sitio',
    'Aggiungi ai preferiti': 'Añadir a marcadores', 'Rimuovi dai preferiti': 'Quitar de marcadores',
    'Passa alle schede incognito': 'Cambiar a pestañas privadas', 'Torna alle schede normali': 'Volver a pestañas normales',
    'Nuova scheda in incognito': 'Nueva pestaña privada', 'Download recenti': 'Descargas recientes',
    'Umbrella VPN': 'Umbrella VPN', 'Protezione annunci e tracker': 'Protección contra anuncios y rastreadores',
    'Modalità performance': 'Modo rendimiento', 'Dati sul dispositivo': 'Los datos permanecen en este dispositivo',
    'CONFIGURAZIONE INIZIALE': 'CONFIGURACIÓN INICIAL', 'Importa dati': 'Importar datos',
    'Browser predefinito': 'Navegador predeterminado', 'Tema': 'Tema', 'Porta i tuoi dati su Umbrella': 'Trae tus datos a Umbrella',
    'Scegli il browser predefinito': 'Elige el navegador predeterminado', 'La VPN, se ti serve': 'VPN, si la necesitas',
    'Dai il tuo stile a Umbrella': 'Personaliza Umbrella',
    'Importa i tuoi preferiti e la cronologia dai browser già presenti sul tuo PC. Puoi farlo anche in seguito dalle Impostazioni.':
      'Importa marcadores e historial de los navegadores que ya tienes en el PC. También puedes hacerlo más tarde desde Configuración.',
    'Registra Umbrella tra le app browser disponibili. Windows ti chiederà di confermare la scelta: nessuna app può cambiarla al posto tuo.':
      'Registra Umbrella como navegador disponible. Windows te pedirá confirmarlo; ninguna aplicación puede cambiarlo por ti.',
    'Umbrella non include server VPN: usa il client ufficiale WireGuard e un profilo del tuo provider. Puoi anche saltare questo passaggio e configurarla quando vuoi.':
      'Umbrella no incluye servidores VPN. Usa el cliente oficial de WireGuard y un perfil de tu proveedor. Puedes omitir este paso y configurarlo más tarde.',
    'Importa da qualsiasi browser supportato': 'Importa desde cualquier navegador compatible',
    'Importa dati da un browser': 'Importar datos desde un navegador',
    'Importa un file HTML/JSON invece': 'Importar un archivo HTML/JSON',
    'Configura più tardi': 'Configurar más tarde', 'Continua': 'Continuar', 'Inizia a navigare': 'Empezar a navegar',
    'Salvataggio…': 'Guardando…', 'Chiaro': 'Claro', 'Scuro': 'Oscuro', 'Sistema': 'Sistema',
    'Cerca nelle impostazioni': 'Buscar en Configuración', 'Profili e dati': 'Perfiles y datos',
    'Aspetto e comportamento': 'Apariencia y comportamiento', 'Privacy e sicurezza': 'Privacidad y seguridad',
    'Prestazioni': 'Rendimiento', "All'avvio": 'Al iniciar', 'Informazioni': 'Acerca de',
    'Barre degli strumenti': 'Barras de herramientas', 'Personalizzazione della Nuova scheda': 'Personalización de nueva pestaña',
    'Colore principale di Umbrella': 'Color principal de Umbrella', 'Colore principale': 'Color principal',
    'Colore dell’orologio': 'Color del reloj', 'Prestazioni e memoria': 'Rendimiento y memoria',
    'Icona della ricerca': 'Icono de búsqueda', 'Icona della barra di ricerca': 'Icono de la barra de búsqueda',
    'Logo Umbrella': 'Logotipo de Umbrella', 'Lente': 'Lupa',
    'Blocco annunci integrato': 'Bloqueador de anuncios integrado', 'Popup di accesso': 'Ventanas emergentes de inicio de sesión',
    'Dati di navigazione': 'Datos de navegación', 'Gestione file': 'Gestión de archivos',
    'Importa o esporta i tuoi dati': 'Importar o exportar tus datos', 'Apri i link con Umbrella': 'Abrir enlaces con Umbrella',
    'Lingua': 'Idioma',
    'Scegli l’aspetto dell’interfaccia e delle ricerche DuckDuckGo.': 'Elige el aspecto de la interfaz y las búsquedas de DuckDuckGo.',
    'Passaggio': 'Paso', 'di': 'de', 'Umbrella è già predefinito': 'Umbrella ya es el navegador predeterminado',
    'I link HTTP e HTTPS del sistema vengono già aperti da Umbrella.': 'Umbrella ya abre los enlaces HTTP y HTTPS del sistema.',
    'Faremo comparire Umbrella nella pagina delle app predefinite di Windows. Nella schermata che si apre seleziona Umbrella e assegna HTTP e HTTPS.':
      'Abriremos la página de aplicaciones predeterminadas de Windows. Selecciona Umbrella y asígnale HTTP y HTTPS.',
    'Apertura…': 'Abriendo…', 'Apri impostazioni Windows': 'Abrir Configuración de Windows',
    'Verifica browser predefinito': 'Verificar navegador predeterminado',
    "Windows mantiene il controllo dell'impostazione predefinita per proteggere le tue preferenze.":
      'Windows controla la configuración del navegador predeterminado para proteger tus preferencias.',
    'Umbrella cerca i profili presenti sul PC: Chrome, Edge, Firefox, Brave, Opera, Opera GX, Vivaldi, Yandex, Chromium e altri profili compatibili.':
      'Umbrella busca perfiles en tu PC: Chrome, Edge, Firefox, Brave, Opera, Opera GX, Vivaldi, Yandex, Chromium y otros perfiles compatibles.',
    'Puoi trasferire preferiti e cronologia. Password, cookie e sessioni non vengono copiati.':
      'Puedes transferir marcadores e historial. No se copian contraseñas, cookies ni sesiones.',
    'Bianco': 'Blanco', 'Notte': 'Noche', 'Segue Windows': 'Según Windows',
    'Potrai cambiare queste preferenze in qualsiasi momento dalle impostazioni.':
      'Puedes cambiar estas preferencias en cualquier momento desde Configuración.',
    'Umbrella risulta già il browser predefinito.': 'Umbrella ya es el navegador predeterminado.',
    'Nelle Impostazioni di Windows cerca Umbrella e selezionalo per HTTP e HTTPS. Poi torna qui e premi “Verifica”.':
      'Busca Umbrella en la Configuración de Windows y selecciónalo para HTTP y HTTPS. Después vuelve aquí y pulsa «Verificar».',
    'Non è stato possibile aprire le impostazioni. Puoi cercare Umbrella manualmente nelle app predefinite.':
      'No se pudo abrir Configuración. Puedes seleccionar Umbrella manualmente en las aplicaciones predeterminadas.',
    'Non è stato possibile registrare Umbrella. Prova ad aprire manualmente le app predefinite di Windows.':
      'No se pudo registrar Umbrella. Abre manualmente las aplicaciones predeterminadas de Windows.',
    'Perfetto: Umbrella è il browser predefinito.': 'Perfecto: Umbrella es el navegador predeterminado.',
    'Windows non ha ancora assegnato entrambi i protocolli a Umbrella. Apri le impostazioni e seleziona HTTP e HTTPS.':
      'Windows aún no ha asignado ambos protocolos a Umbrella. Abre Configuración y selecciona HTTP y HTTPS.',
    'Non è stato possibile verificare lo stato del browser predefinito.':
      'No se pudo verificar el estado del navegador predeterminado.',
    'Non è stato possibile salvare le impostazioni. Riprova.': 'No se pudo guardar la configuración. Inténtalo de nuevo.',
    'VPN connessa': 'VPN conectada', 'Aggiungi un profilo VPN': 'Añadir un perfil VPN',
    'Serve il client WireGuard': 'Se necesita el cliente WireGuard',
    'Il tunnel è attivo: il traffico di Windows passa dal server scelto.':
      'El túnel está activo: el tráfico de Windows pasa por el servidor seleccionado.',
    'WireGuard è installato. Scarica un file .conf dal tuo account Proton Free e importalo qui sotto.':
      'WireGuard está instalado. Descarga un archivo .conf de tu cuenta Proton Free e impórtalo aquí.',
    'Installa il client ufficiale WireGuard, poi crea un profilo gratuito Proton e importa il file .conf. Tre passaggi, cinque minuti.':
      'Instala el cliente oficial de WireGuard, crea un perfil gratuito de Proton e importa el archivo .conf. Tres pasos, cinco minutos.',
    '1. Installa WireGuard': '1. Instalar WireGuard', '2. Crea il profilo Proton Free': '2. Crear un perfil Proton Free',
    '3. Importa il file .conf': '3. Importar el archivo .conf', 'Profilo Proton Free': 'Perfil Proton Free',
    'La VPN è di sistema: instrada tutto il traffico di Windows, non solo Umbrella, e non ha un Kill Switch dedicato.':
      'La VPN es del sistema: enruta todo el tráfico de Windows, no solo el de Umbrella, y no tiene un kill switch dedicado.',
    'Salta la VPN': 'Omitir VPN', 'Continua senza cambiare': 'Continuar sin cambios'
  }
};

export function translate(language: LanguageCode, text: string) {
  return translations[language]?.[text] ?? (language === 'it' ? text : translations.en?.[text] ?? text);
}
