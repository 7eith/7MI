import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

export type Language = 'en' | 'fr';

export const DEFAULT_LANGUAGE: Language = 'en';
const STORAGE_KEY = '7mi.language';

export function isLanguage(value: unknown): value is Language {
  return value === 'en' || value === 'fr';
}

function readStoredLanguage(): Language {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (isLanguage(stored)) return stored;
  } catch {
    // Storage unavailable (strict private browsing): fall back to the default language.
  }
  return DEFAULT_LANGUAGE;
}

export function localeFor(language: Language): string {
  return language === 'fr' ? 'fr-FR' : 'en-US';
}

let activeLanguage: Language =
  typeof window === 'undefined' ? DEFAULT_LANGUAGE : readStoredLanguage();

export function getLanguage(): Language {
  return activeLanguage;
}

export function getLocale(): string {
  return localeFor(activeLanguage);
}

const messages = {
  'common.retry': { en: 'Try again', fr: 'Réessayer' },
  'common.cancel': { en: 'Cancel', fr: 'Annuler' },
  'common.save': { en: 'Save', fr: 'Enregistrer' },
  'common.close': { en: 'Close', fr: 'Fermer' },
  'common.loading': { en: 'Loading…', fr: 'Chargement…' },
  'common.previous': { en: 'Previous', fr: 'Précédent' },
  'common.next': { en: 'Next', fr: 'Suivant' },
  'common.back': { en: 'Back', fr: 'Retour' },
  'common.unknownArtist': { en: 'Unknown artist', fr: 'Artiste inconnu' },
  'common.playlist': { en: 'Playlist', fr: 'Playlist' },
  'common.albums': { en: 'Albums', fr: 'Albums' },
  'common.artists': { en: 'Artists', fr: 'Artistes' },
  'common.tracks': { en: 'Tracks', fr: 'Morceaux' },
  'common.all': { en: 'All', fr: 'Tout' },
  'common.refresh': { en: 'Refresh', fr: 'Rafraîchir' },
  'common.browseLibrary': { en: 'Browse library', fr: 'Parcourir la bibliothèque' },

  // Application shell
  'app.loading': { en: 'Loading 7MI…', fr: 'Chargement de 7MI…' },
  'app.startingCore': { en: 'Starting 7MI Core…', fr: 'Démarrage du Core 7MI…' },
  'app.startingCoreHint': {
    en: 'Waiting for the Core to finish loading. The first launch can take a few seconds while it compiles.',
    fr: 'En attente de la fin du chargement du Core. Le premier lancement peut prendre quelques secondes le temps de la compilation.',
  },
  'app.startingCoreSlowHint': {
    en: 'Still waiting for the Core. Make sure it is running (in dev: moon run core:dev) and check its logs.',
    fr: 'Toujours en attente du Core. Vérifiez qu’il est démarré (en dev : moon run core:dev) et consultez ses logs.',
  },
  'app.checkingSession': { en: 'Checking session…', fr: 'Vérification de la session…' },
  'app.coreUnreachable': { en: 'Unable to reach Core', fr: 'Connexion au Core impossible' },
  'app.coreUnreachableHint': {
    en: 'Check that Core is running and the network is available, then try again.',
    fr: 'Vérifiez que le Core est démarré et que le réseau répond, puis réessayez.',
  },
  'app.unavailable': { en: '7MI is unreachable', fr: '7MI n’est pas joignable' },
  'app.configUnavailable': { en: 'Configuration unavailable', fr: 'Configuration indisponible' },
  'app.notFoundTitle': { en: 'Page not found', fr: 'Page introuvable' },
  'app.notFoundText': {
    en: 'This address does not match any section of 7MI. Go back to the home page to keep listening.',
    fr: 'Cette adresse ne correspond à aucune section de 7MI. Revenez à l’accueil pour continuer votre écoute.',
  },
  'app.backHome': { en: 'Back to home', fr: 'Retour à l’accueil' },
  'app.navigation': { en: 'Navigation', fr: 'Navigation' },
  'app.closeNavigation': { en: 'Close navigation', fr: 'Fermer la navigation' },

  // Sidebar
  'sidebar.tagline': { en: 'Personal music', fr: 'Musique personnelle' },
  'sidebar.homeAria': { en: '7MI — Home', fr: '7MI — Accueil' },
  'sidebar.listen': { en: 'Listen', fr: 'Écouter' },
  'sidebar.account': { en: 'Account', fr: 'Compte' },
  'nav.home': { en: 'Home', fr: 'Accueil' },
  'nav.search': { en: 'Search', fr: 'Recherche' },
  'nav.library': { en: 'Library', fr: 'Bibliothèque' },
  'nav.favorites': { en: 'Favorites', fr: 'Favoris' },
  'nav.playlists': { en: 'Playlists', fr: 'Playlists' },
  'nav.queue': { en: 'Queue', fr: 'File d’attente' },
  'nav.myAccount': { en: 'My account', fr: 'Mon compte' },
  'nav.settings': { en: 'Settings', fr: 'Réglages' },
  'nav.admin': { en: 'Administration', fr: 'Administration' },
  'nav.car': { en: 'Car mode', fr: 'Mode voiture' },
  'sidebar.roleMember': { en: 'member', fr: 'membre' },
  'sidebar.logoutConfirm': {
    en: 'Sign out and clear local data for this account?',
    fr: 'Se déconnecter et effacer les données locales de ce compte ?',
  },
  'sidebar.logout': { en: 'Sign out', fr: 'Se déconnecter' },

  // Topbar
  'topbar.openNav': { en: 'Open navigation', fr: 'Ouvrir la navigation' },
  'topbar.homeAria': { en: '7MI Home', fr: 'Accueil 7MI' },
  'topbar.searchLabel': { en: 'Search the library', fr: 'Rechercher dans la bibliothèque' },
  'topbar.searchPlaceholder': {
    en: 'Search for an artist, album, or track…',
    fr: 'Rechercher un artiste, un album, un morceau…',
  },
  'topbar.coreOffline': { en: 'Core offline', fr: 'Core hors ligne' },
  'topbar.coreOnline': { en: 'Core online', fr: 'Core en ligne' },
  'topbar.coreChecking': { en: 'Checking…', fr: 'Vérification…' },
  'topbar.coreDegraded': { en: 'Core degraded', fr: 'Core dégradé' },
  'topbar.healthTitle': {
    en: 'Database: {database} · Navidrome: {navidrome} · Lidarr: {lidarr}',
    fr: 'Base : {database} · Navidrome : {navidrome} · Lidarr : {lidarr}',
  },
  'topbar.refreshCore': { en: 'Refresh Core status', fr: 'Rafraîchir l’état du Core' },

  // Feedback / forms / modal
  'feedback.unknownError': { en: 'Unknown error', fr: 'Erreur inconnue' },
  'feedback.loadFailed': { en: 'Unable to load this section', fr: 'Impossible de charger cette section' },
  'feedback.navidromeMissingTitle': {
    en: 'Navidrome is not configured yet',
    fr: 'Navidrome n’est pas encore configuré',
  },
  'feedback.navidromeMissingText': {
    en: 'Set NAVIDROME_URL, NAVIDROME_SERVICE_USERNAME and NAVIDROME_SERVICE_PASSWORD in .env, then restart Core. The service account is verified and encrypted at startup.',
    fr: 'Renseignez NAVIDROME_URL, NAVIDROME_SERVICE_USERNAME et NAVIDROME_SERVICE_PASSWORD dans .env, puis redémarrez le Core. Le compte de service est vérifié et chiffré au démarrage.',
  },
  'form.unexpectedError': {
    en: 'An unexpected error occurred.',
    fr: 'Une erreur inattendue est survenue.',
  },
  'modal.closeWindow': { en: 'Close window', fr: 'Fermer la fenêtre' },

  // Album / artist cards
  'albumCard.trackCount.one': { en: '{count} track', fr: '{count} piste' },
  'albumCard.trackCount.other': { en: '{count} tracks', fr: '{count} pistes' },
  'albumCard.album': { en: 'Album', fr: 'Album' },
  'artistCard.albumCount.one': { en: '{count} album', fr: '{count} album' },
  'artistCard.albumCount.other': { en: '{count} albums', fr: '{count} albums' },

  // Favorite / rating / add to playlist
  'favorite.remove': { en: 'Remove from favorites', fr: 'Retirer des favoris' },
  'favorite.add': { en: 'Add to favorites', fr: 'Ajouter aux favoris' },
  'favorite.error': { en: 'Favorites error', fr: 'Erreur favoris' },
  'rating.error': {
    en: 'Error while saving rating',
    fr: 'Erreur lors de l’enregistrement de la note',
  },
  'rating.title': { en: 'Rating: {rating}/5', fr: 'Note : {rating}/5' },
  'rating.starAria.one': { en: '{count} star', fr: '{count} étoile' },
  'rating.starAria.other': { en: '{count} stars', fr: '{count} étoiles' },
  'addToPlaylist.button': { en: 'Add to a playlist', fr: 'Ajouter à une playlist' },
  'addToPlaylist.heading': { en: 'Add to…', fr: 'Ajouter à…' },
  'addToPlaylist.empty': { en: 'No playlists', fr: 'Aucune playlist' },
  'addToPlaylist.newPrompt': { en: 'New playlist name', fr: 'Nom de la nouvelle playlist' },
  'addToPlaylist.new': { en: 'New playlist…', fr: 'Nouvelle playlist…' },
  'addToPlaylist.error': { en: 'Error while adding', fr: 'Erreur lors de l’ajout' },

  // Track list
  'trackList.playAria': { en: 'Play {title}', fr: 'Lire {title}' },
  'trackList.moveUpAria': { en: 'Move track up', fr: 'Monter la piste' },
  'trackList.moveUp': { en: 'Move up', fr: 'Monter' },
  'trackList.moveDownAria': { en: 'Move track down', fr: 'Descendre la piste' },
  'trackList.moveDown': { en: 'Move down', fr: 'Descendre' },
  'trackList.removeAria': {
    en: 'Remove {title} from playlist',
    fr: 'Retirer {title} de la playlist',
  },
  'trackList.remove': { en: 'Remove from playlist', fr: 'Retirer de la playlist' },

  // Player bar
  'player.noTrack': { en: 'Nothing playing', fr: 'Aucune lecture en cours' },
  'player.noTrackHint': {
    en: 'Pick a track from the library to start the queue.',
    fr: 'Choisissez un morceau dans la bibliothèque pour lancer la file d’attente.',
  },
  'player.previous': { en: 'Previous track', fr: 'Piste précédente' },
  'player.next': { en: 'Next track', fr: 'Piste suivante' },
  'player.play': { en: 'Play', fr: 'Lecture' },
  'player.pause': { en: 'Pause', fr: 'Pause' },
  'player.seekPosition': { en: 'Playback position', fr: 'Position de lecture' },
  'player.mute': { en: 'Mute', fr: 'Couper le son' },
  'player.unmute': { en: 'Unmute', fr: 'Rétablir le son' },
  'player.volume': { en: 'Volume', fr: 'Volume' },
  'player.queueAria': { en: 'Queue ({count})', fr: 'File d’attente ({count})' },
  'player.queue': { en: 'Queue', fr: 'File d’attente' },
  'player.lyrics': { en: 'Lyrics', fr: 'Paroles' },

  // Lyrics
  'lyrics.title': { en: 'Lyrics', fr: 'Paroles' },
  'lyrics.loading': { en: 'Loading lyrics…', fr: 'Chargement des paroles…' },
  'lyrics.emptyTitle': { en: 'No lyrics available', fr: 'Aucune parole disponible' },
  'lyrics.emptyText': {
    en: 'Navidrome and LRCLIB did not return lyrics for this track.',
    fr: 'Navidrome et LRCLIB n’ont renvoyé aucune parole pour ce morceau.',
  },
  'lyrics.synced': { en: 'Synced', fr: 'Synchronisées' },
  'lyrics.unsynced': { en: 'Unsynced', fr: 'Non synchronisées' },
  'lyrics.seekToLine': { en: 'Jump to this line', fr: 'Aller à cette ligne' },
  'lyrics.playingHint': {
    en: 'Lyrics scroll automatically; click a line to seek.',
    fr: 'Les paroles défilent automatiquement ; cliquez sur une ligne pour vous y rendre.',
  },
  'lyrics.pausedHint': { en: 'Playback paused.', fr: 'Lecture en pause.' },

  // Auth screens
  'auth.tagline': { en: 'Personal music', fr: 'Musique personnelle' },
  'auth.phaseOne': {
    en: 'PHASE 4 · SPOTIFY-LIKE + 2DIN',
    fr: 'PHASE 4 · SPOTIFY-LIKE + 2DIN',
  },
  'auth.statusInstall': { en: 'INSTALL', fr: 'INSTALL' },
  'auth.statusLocked': { en: 'LOCKED', fr: 'LOCKED' },
  'auth.statusUpdate': { en: 'UPDATE', fr: 'UPDATE' },
  'auth.headUnit': { en: '7MI · Head unit', fr: '7MI · Head unit' },
  'auth.noAccount': { en: 'No account configured', fr: 'Aucun compte configuré' },
  'auth.sessionRequired': { en: 'Session required', fr: 'Session requise' },
  'auth.tempPassword': { en: 'Temporary password', fr: 'Mot de passe temporaire' },
  'auth.navidromeService': {
    en: 'Navidrome · encrypted service account',
    fr: 'Navidrome · compte de service chiffré',
  },
  'auth.featureLocalAccounts': { en: 'Local Argon2id accounts', fr: 'Comptes locaux Argon2id' },
  'auth.featureLocalAccountsDetail': {
    en: 'Opaque sessions: httpOnly cookie in the PWA, Bearer token for Tauri.',
    fr: 'Sessions opaques : cookie httpOnly en PWA, jeton Bearer pour Tauri.',
  },
  'auth.featureNavidrome': {
    en: 'Navidrome behind a service account',
    fr: 'Navidrome derrière un compte de service',
  },
  'auth.featureNavidromeDetail': {
    en: 'AES-256-GCM encrypted token, never exposed to the client.',
    fr: 'Jeton chiffré AES-256-GCM, jamais exposé au client.',
  },
  'auth.featureIsolation': {
    en: 'Per-user isolated data',
    fr: 'Données isolées par utilisateur',
  },
  'auth.featureIsolationDetail': {
    en: 'Favorites, ratings, playlists, history and preferences.',
    fr: 'Favoris, notes, playlists, historique et préférences.',
  },
  'auth.footerPhase': { en: 'PHASE 1 · MUSIC MVP', fr: 'PHASE 1 · MVP MUSIQUE' },
  'auth.modeSetupKicker': { en: 'Setup', fr: 'Initialisation' },
  'auth.modeSetupTitle': { en: 'First-time setup.', fr: 'Première mise en route.' },
  'auth.modeSetupText': {
    en: 'Create the administrator account using the setup token provided in APP_SETUP_TOKEN. This step can only be done once.',
    fr: 'Créez le compte administrateur avec le jeton de setup fourni dans APP_SETUP_TOKEN. Cette étape ne peut être effectuée qu’une seule fois.',
  },
  'auth.modeLoginKicker': { en: 'Sign in', fr: 'Connexion' },
  'auth.modeLoginTitle': { en: 'Welcome back.', fr: 'Bon retour au volant.' },
  'auth.modeLoginText': {
    en: 'Sign in with your 7MI account — not your Navidrome account. Your favorites, playlists and preferences follow your account.',
    fr: 'Connectez-vous avec votre compte 7MI — pas votre compte Navidrome. Vos favoris, playlists et préférences suivent votre compte.',
  },
  'auth.modePasswordKicker': { en: 'Account security', fr: 'Sécurité du compte' },
  'auth.modePasswordTitle': {
    en: 'Choose a new password.',
    fr: 'Choisissez un nouveau mot de passe.',
  },
  'auth.modePasswordText': {
    en: 'A temporary password was set by an administrator. Change it now to continue.',
    fr: 'Un mot de passe temporaire a été défini par un administrateur. Changez-le maintenant pour continuer.',
  },
  'auth.passwordMinError': {
    en: 'The password must contain at least 8 characters.',
    fr: 'Le mot de passe doit contenir au moins 8 caractères.',
  },
  'auth.passwordMismatch': {
    en: 'The two passwords do not match.',
    fr: 'Les deux mots de passe ne correspondent pas.',
  },
  'auth.passwordSameAsCurrent': {
    en: 'The new password must be different from the current password.',
    fr: 'Le nouveau mot de passe doit être différent du mot de passe actuel.',
  },
  'auth.passwordMinNewError': {
    en: 'The new password must contain at least 8 characters.',
    fr: 'Le nouveau mot de passe doit contenir au moins 8 caractères.',
  },
  'auth.setupTitle': { en: 'Create the administrator account', fr: 'Créer le compte administrateur' },
  'auth.setupSubtitle': {
    en: 'This account controls Core and gives access to the admin console.',
    fr: 'Ce compte pilote le Core et donne accès à la console d’administration.',
  },
  'auth.setupTokenHint': {
    en: 'Provided by the server administrator (APP_SETUP_TOKEN).',
    fr: 'Fourni par l’administrateur du serveur (APP_SETUP_TOKEN).',
  },
  'auth.setupFooter': {
    en: 'The setup token is the APP_SETUP_TOKEN variable from Core. Once this form is submitted, the setup endpoint is disabled.',
    fr: 'Le jeton de setup correspond à la variable APP_SETUP_TOKEN du Core. Une fois ce formulaire validé, l’endpoint d’initialisation est désactivé.',
  },
  'auth.setupTokenLabel': { en: 'Setup token', fr: 'Jeton de setup' },
  'auth.secretTokenPlaceholder': { en: 'Secret token', fr: 'Jeton secret' },
  'auth.username': { en: 'Username', fr: 'Nom d’utilisateur' },
  'auth.displayName': { en: 'Display name', fr: 'Nom affiché' },
  'auth.optional': { en: 'Optional', fr: 'Optionnel' },
  'auth.adminPlaceholder': { en: 'Administrator', fr: 'Administrateur' },
  'auth.password': { en: 'Password', fr: 'Mot de passe' },
  'auth.passwordHint': { en: 'At least 8 characters.', fr: '8 caractères minimum.' },
  'auth.confirm': { en: 'Confirmation', fr: 'Confirmation' },
  'auth.createAccount': { en: 'Create account and sign in', fr: 'Créer le compte et se connecter' },
  'auth.setupCreatedLoginFailed': {
    en: 'The administrator account was created, but automatic sign-in failed. Reload the page to sign in.',
    fr: 'Le compte administrateur a été créé, mais la connexion automatique a échoué. Rechargez la page pour vous connecter.',
  },
  'auth.loginTitle': { en: 'Sign in', fr: 'Connexion' },
  'auth.loginSubtitle': {
    en: 'Access your music library and playlists.',
    fr: 'Accédez à votre bibliothèque musicale et à vos playlists.',
  },
  'auth.invalidCredentials': {
    en: 'Invalid credentials or disabled account.',
    fr: 'Identifiants invalides ou compte désactivé.',
  },
  'auth.secureSession': {
    en: 'Session secured by an httpOnly cookie (PWA) or Bearer token (Tauri).',
    fr: 'Session sécurisée par cookie httpOnly (PWA) ou jeton Bearer (Tauri).',
  },
  'auth.accountsByAdmin': {
    en: 'Accounts are created by an administrator from the admin console.',
    fr: 'Les comptes sont créés par un administrateur depuis la console d’administration.',
  },
  'auth.usernamePlaceholder': { en: 'your-username', fr: 'votre-identifiant' },
  'auth.signIn': { en: 'Sign in', fr: 'Se connecter' },
  'auth.changePasswordTitle': { en: 'New password', fr: 'Nouveau mot de passe' },
  'auth.changePasswordSubtitle': {
    en: 'Account @{username}. This change is required before you can access music.',
    fr: 'Compte @{username}. Ce changement est obligatoire avant d’accéder à la musique.',
  },
  'auth.otherSessionsRevoked': {
    en: 'Other sessions for this account will be revoked.',
    fr: 'Les autres sessions de ce compte seront révoquées.',
  },
  'auth.currentTempPassword': { en: 'Current password (temporary)', fr: 'Mot de passe actuel (temporaire)' },
  'auth.newPassword': { en: 'New password', fr: 'Nouveau mot de passe' },
  'auth.newPasswordPlaceholder': { en: 'Min. 8 characters', fr: '8 caractères min.' },
  'auth.passwordHashedNotice': {
    en: 'The password is hashed with Argon2id in Core and is never stored in plain text.',
    fr: 'Le mot de passe est haché avec Argon2id côté Core et n’est jamais stocké en clair.',
  },
  'auth.savePassword': { en: 'Save password', fr: 'Enregistrer le mot de passe' },

  // Home
  'home.greeting.night': { en: 'Good night', fr: 'Bonne nuit' },
  'home.greeting.morning': { en: 'Good morning', fr: 'Bonjour' },
  'home.greeting.afternoon': { en: 'Good afternoon', fr: 'Bon après-midi' },
  'home.greeting.evening': { en: 'Good evening', fr: 'Bonsoir' },
  'home.intro': {
    en: 'Find your recent listens, new library additions and favorites. Music is served by Core through the Navidrome service account.',
    fr: 'Retrouvez vos écoutes récentes, les nouveautés de la bibliothèque et vos favoris. La musique est servie par le Core via le compte de service Navidrome.',
  },
  'home.exploreLibrary': { en: 'Explore the library', fr: 'Explorer la bibliothèque' },
  'home.search': { en: 'Search', fr: 'Rechercher' },
  'home.phaseMvp': { en: 'Phase 3 · Daily mixes', fr: 'Phase 3 · Mixes quotidiens' },
  'home.forYou': { en: 'Made for you', fr: 'Fait pour vous' },
  'home.mixes': { en: 'Mixes and daylist', fr: 'Mixes et daylist' },
  'home.mixesLoading': { en: 'Building your mixes…', fr: 'Préparation de vos mixes…' },
  'home.mixKind.daily': { en: 'Daily mix', fr: 'Mix quotidien' },
  'home.mixKind.discover': { en: 'Discover weekly', fr: 'Découvertes' },
  'home.mixKind.daylist': { en: 'Daylist', fr: 'Daylist' },
  'home.mixKind.radio': { en: 'Radio', fr: 'Radio' },
  'home.mixTrackCount.one': { en: '{count} track', fr: '{count} morceau' },
  'home.mixTrackCount.other': { en: '{count} tracks', fr: '{count} morceaux' },
  'home.following': { en: 'Following', fr: 'Abonnements' },
  'home.followedReleases': { en: 'Releases from followed artists', fr: 'Sorties des artistes suivis' },
  'home.releaseAvailable': { en: 'In library', fr: 'Dans la bibliothèque' },
  'home.releaseMissing': { en: 'Missing', fr: 'Manquant' },
  'home.noFollowedReleasesTitle': { en: 'No releases found yet', fr: 'Aucune sortie trouvée' },
  'home.noFollowedReleasesDescription': {
    en: 'Follow artists from their page to see their local albums and MusicBrainz releases here.',
    fr: 'Suivez des artistes depuis leur page pour voir ici leurs albums locaux et leurs sorties MusicBrainz.',
  },
  'home.favoritesCount.one': { en: '{count} favorite saved', fr: '{count} favori enregistré' },
  'home.favoritesCount.other': { en: '{count} favorites saved', fr: '{count} favoris enregistrés' },
  'home.favoritesLoading': { en: 'Loading favorites…', fr: 'Chargement des favoris…' },
  'home.loadingHome': { en: 'Loading your home…', fr: 'Chargement de votre accueil…' },
  'home.resume': { en: 'Resume', fr: 'Reprendre' },
  'home.recentlyPlayed': { en: 'Recently played', fr: 'Écoutés récemment' },
  'home.yourFavorites': { en: 'Your favorites', fr: 'Vos favoris' },
  'home.library': { en: 'Library', fr: 'Bibliothèque' },
  'home.newReleases': { en: 'New additions', fr: 'Nouveautés' },
  'home.viewAll': { en: 'View all', fr: 'Tout voir' },
  'home.noAlbumsTitle': { en: 'No albums in the library', fr: 'Aucun album dans la bibliothèque' },
  'home.noAlbumsDescription': {
    en: 'Add music to Navidrome and run a scan to see it appear here.',
    fr: 'Ajoutez de la musique dans Navidrome puis lancez un scan pour la voir apparaître ici.',
  },
  'home.yourClassics': { en: 'Your classics', fr: 'Vos classiques' },
  'home.playedOften': { en: 'Frequently played', fr: 'Écoutés souvent' },
  'home.yourCollection': { en: 'Your collection', fr: 'Votre collection' },
  'home.favorites': { en: 'Favorites', fr: 'Favoris' },
  'home.allFavorites': { en: 'All favorites', fr: 'Tous les favoris' },
  'home.noFavoritesTitle': { en: 'No favorites yet', fr: 'Aucun favori pour le moment' },
  'home.noFavoritesDescription': {
    en: 'Tap the heart on a track, album or artist to find it here. Favorites belong to your account.',
    fr: 'Touchez le cœur sur un morceau, un album ou un artiste pour le retrouver ici. Les favoris sont propres à votre compte.',
  },

  // Search
  'search.eyebrow': { en: 'Search', fr: 'Recherche' },
  'search.title': { en: 'Find a sound', fr: 'Trouver un son' },
  'search.subtitle': {
    en: 'FTS5 search with typo tolerance and filters: artist:, album:, year:, format:flac, kind:, is:liked. Missing albums can be requested.',
    fr: 'Recherche FTS5 tolérante aux fautes avec filtres : artist:, album:, year:, format:flac, kind:, is:liked. Les albums absents peuvent être demandés.',
  },
  'search.filtersHint': { en: 'Filters', fr: 'Filtres' },
  'search.filtersSyntax': {
    en: 'Syntax: artist:daft year:1990-2005 format:flac kind:track is:liked',
    fr: 'Syntaxe : artist:daft year:1990-2005 format:flac kind:track is:liked',
  },
  'search.placeholder': { en: 'Artist, album, track…', fr: 'Artiste, album, morceau…' },
  'search.aria': { en: 'Search term', fr: 'Terme de recherche' },
  'search.submit': { en: 'Search', fr: 'Rechercher' },
  'search.emptyTitle': { en: 'What do you want to listen to?', fr: 'Que voulez-vous écouter ?' },
  'search.emptyDescription': {
    en: 'Enter the name of an artist, album or track. Search is case-insensitive and limited to 100 characters.',
    fr: 'Saisissez le nom d’un artiste, d’un album ou d’un morceau. La recherche est insensible à la casse et limitée à 100 caractères.',
  },
  'search.searching': { en: 'Searching for “{query}”…', fr: 'Recherche de « {query} »…' },
  'search.results.one': { en: '{count} local result for', fr: '{count} résultat local pour' },
  'search.results.other': { en: '{count} local results for', fr: '{count} résultats locaux pour' },
  'search.noResultsTitle': {
    en: 'No results in the library',
    fr: 'Aucun résultat dans la bibliothèque',
  },
  'search.noResultsDescription': {
    en: 'Check the spelling or try another title. Albums missing from the library are listed below.',
    fr: 'Vérifiez l’orthographe ou essayez un autre titre. Les albums absents de la bibliothèque sont listés plus bas.',
  },
  'search.categoryEmptyTitle': {
    en: 'No results in this category',
    fr: 'Aucun résultat dans cette catégorie',
  },
  'search.categoryEmptyDescription': {
    en: 'Try the “All” tab or adjust your search.',
    fr: 'Essayez l’onglet « Tout » ou modifiez votre recherche.',
  },
  'search.remoteTitle': { en: 'Not in your library', fr: 'Pas dans votre bibliothèque' },
  'search.remoteSubtitle': {
    en: 'Albums found on MusicBrainz.',
    fr: 'Albums trouvés sur MusicBrainz.',
  },
  'search.remoteLoading': { en: 'Searching MusicBrainz…', fr: 'Recherche sur MusicBrainz…' },
  'search.remoteEmpty': {
    en: 'No other album found on MusicBrainz.',
    fr: 'Aucun autre album trouvé sur MusicBrainz.',
  },

  // Library
  'library.sortBy': { en: 'Sort by', fr: 'Trier par' },
  'library.sort.newest': { en: 'Recently added', fr: 'Ajouts récents' },
  'library.sort.frequent': { en: 'Most played', fr: 'Les plus écoutés' },
  'library.sort.albumAZ': { en: 'Albums A → Z', fr: 'Albums A → Z' },
  'library.sort.artist': { en: 'By artist', fr: 'Par artiste' },
  'library.sort.random': { en: 'Random', fr: 'Aléatoire' },
  'library.loadingAlbums': { en: 'Loading albums…', fr: 'Chargement des albums…' },
  'library.noAlbumsTitle': { en: 'No albums', fr: 'Aucun album' },
  'library.noAlbumsDescription': {
    en: 'The Navidrome library is empty or no album matches this sort order.',
    fr: 'La bibliothèque Navidrome est vide ou aucun album ne correspond à ce classement.',
  },
  'library.page': { en: 'Page {page} · {count} album(s)', fr: 'Page {page} · {count} album(s)' },
  'library.loadingArtists': { en: 'Loading artists…', fr: 'Chargement des artistes…' },
  'library.filterArtists': { en: 'Filter artists…', fr: 'Filtrer les artistes…' },
  'library.noArtistMatch': { en: 'No matching artists', fr: 'Aucun artiste ne correspond' },
  'library.noArtists': { en: 'No artists', fr: 'Aucun artiste' },
  'library.artistsEmptyDescription': {
    en: 'Artists referenced in Navidrome will appear here.',
    fr: 'Les artistes référencés dans Navidrome apparaîtront ici.',
  },
  'library.loadingGenres': { en: 'Loading genres…', fr: 'Chargement des genres…' },
  'library.filterGenres': { en: 'Filter genres…', fr: 'Filtrer les genres…' },
  'library.noGenreMatch': { en: 'No matching genres', fr: 'Aucun genre ne correspond' },
  'library.noGenres': { en: 'No genres', fr: 'Aucun genre' },
  'library.genresEmptyDescription': {
    en: 'Genres come from the tags in your Navidrome library.',
    fr: 'Les genres sont fournis par les tags de votre bibliothèque Navidrome.',
  },
  'library.genreTrackCount.one': { en: '{count} track', fr: '{count} morceau' },
  'library.genreTrackCount.other': { en: '{count} tracks', fr: '{count} morceaux' },
  'library.genreAlbumCount.one': { en: '{count} album', fr: '{count} album' },
  'library.genreAlbumCount.other': { en: '{count} albums', fr: '{count} albums' },
  'library.eyebrow': { en: 'Library', fr: 'Bibliothèque' },
  'library.title': { en: 'Your music', fr: 'Votre musique' },
  'library.subtitle': {
    en: 'Albums, artists and genres exposed by Navidrome through the Core OpenSubsonic proxy.',
    fr: 'Albums, artistes et genres exposés par Navidrome via le proxy OpenSubsonic du Core.',
  },
  'library.sharedCatalog': { en: 'Shared catalog', fr: 'Catalogue partagé' },

  // Favorites
  'favorites.eyebrow': { en: 'Your collection', fr: 'Votre collection' },
  'favorites.title': { en: 'Favorites', fr: 'Favoris' },
  'favorites.subtitle': {
    en: 'The tracks, albums and artists you have marked with a heart. This list belongs to your account.',
    fr: 'Les morceaux, albums et artistes que vous avez marqués d’un cœur. Cette liste est propre à votre compte.',
  },
  'favorites.playTracks': { en: 'Play tracks', fr: 'Lire les morceaux' },
  'favorites.emptyTitle': { en: 'No favorites yet', fr: 'Aucun favori pour le moment' },
  'favorites.emptyDescription': {
    en: 'Tap the heart on a track, album or artist to find it here.',
    fr: 'Touchez le cœur sur un morceau, un album ou un artiste pour le retrouver ici.',
  },

  // Album
  'album.artworkAlt': { en: 'Artwork for {name}', fr: 'Pochette de {name}' },
  'album.loading': { en: 'Loading album…', fr: 'Chargement de l’album…' },
  'album.eyebrow': { en: 'Album', fr: 'Album' },
  'album.trackCount.one': { en: '{count} track', fr: '{count} piste' },
  'album.trackCount.other': { en: '{count} tracks', fr: '{count} pistes' },
  'album.playAlbum': { en: 'Play album', fr: 'Lire l’album' },
  'album.shuffle': { en: 'Shuffle', fr: 'Aléatoire' },
  'album.tracks': { en: 'Tracks', fr: 'Pistes' },
  'album.noTracksTitle': { en: 'No playable tracks', fr: 'Aucune piste lisible' },
  'album.noTracksDescription': {
    en: 'Navidrome returned no tracks for this album.',
    fr: 'Navidrome n’a retourné aucune piste pour cet album.',
  },

  // Artist
  'artist.portraitAlt': { en: 'Portrait of {name}', fr: 'Portrait de {name}' },
  'artist.loading': { en: 'Loading artist…', fr: 'Chargement de l’artiste…' },
  'artist.eyebrow': { en: 'Artist', fr: 'Artiste' },
  'artist.albumCountLibrary.one': {
    en: '{count} album in the library',
    fr: '{count} album dans la bibliothèque',
  },
  'artist.albumCountLibrary.other': {
    en: '{count} albums in the library',
    fr: '{count} albums dans la bibliothèque',
  },
  'artist.discography': { en: 'Discography', fr: 'Discographie' },
  'artist.noAlbumsTitle': { en: 'No albums', fr: 'Aucun album' },
  'artist.noAlbumsDescription': {
    en: 'No albums by this artist are referenced in Navidrome.',
    fr: 'Aucun album de cet artiste n’est référencé dans Navidrome.',
  },
  'artist.follow': { en: 'Follow', fr: 'Suivre' },
  'artist.following': { en: 'Following', fr: 'Suivi' },
  'artist.followError': {
    en: 'Unable to update follow state.',
    fr: 'Impossible de modifier l’abonnement.',
  },

  // Playlists
  'playlists.eyebrow': { en: 'Your collection', fr: 'Votre collection' },
  'playlists.title': { en: 'Playlists', fr: 'Playlists' },
  'playlists.subtitle': {
    en: 'Your personal lists, in a custom order. They are hidden from other accounts.',
    fr: 'Vos listes personnelles, avec un ordre sur mesure. Elles sont invisibles aux autres comptes.',
  },
  'playlists.new': { en: 'New playlist', fr: 'Nouvelle playlist' },
  'playlists.loading': { en: 'Loading playlists…', fr: 'Chargement des playlists…' },
  'playlists.emptyTitle': { en: 'No playlists', fr: 'Aucune playlist' },
  'playlists.emptyDescription': {
    en: 'Create a playlist, then add tracks from the library, your favorites or the queue.',
    fr: 'Créez une playlist puis ajoutez-y des morceaux depuis la bibliothèque, vos favoris ou la file d’attente.',
  },
  'playlists.createFirst': { en: 'Create my first playlist', fr: 'Créer ma première playlist' },
  'playlists.trackCount.one': { en: '{count} track', fr: '{count} morceau' },
  'playlists.trackCount.other': { en: '{count} tracks', fr: '{count} morceaux' },
  'playlists.updated': { en: 'updated {time}', fr: 'modifiée {time}' },
  'playlists.noDescription': { en: 'No description', fr: 'Sans description' },
  'playlists.modalTitle': { en: 'New playlist', fr: 'Nouvelle playlist' },
  'playlists.modalDescription': {
    en: 'Give it a name; you can add tracks right after.',
    fr: 'Donnez-lui un nom ; vous pourrez ajouter des morceaux juste après.',
  },
  'playlists.create': { en: 'Create', fr: 'Créer' },
  'playlists.name': { en: 'Name', fr: 'Nom' },
  'playlists.namePlaceholder': { en: 'Evening drive', fr: 'Route du soir' },
  'playlists.description': { en: 'Description', fr: 'Description' },
  'playlists.descriptionHint': {
    en: 'Optional, 500 characters max.',
    fr: 'Optionnelle, 500 caractères maximum.',
  },
  'playlists.descriptionPlaceholder': {
    en: 'For highway drives…',
    fr: 'Pour les trajets sur l’autoroute…',
  },

  // Playlist detail
  'playlist.edit': { en: 'Edit', fr: 'Modifier' },
  'playlist.delete': { en: 'Delete', fr: 'Supprimer' },
  'playlist.deleteConfirm': {
    en: 'Permanently delete the playlist “{name}”? Tracks will not be removed from the library.',
    fr: 'Supprimer définitivement la playlist « {name} » ? Les morceaux ne seront pas supprimés de la bibliothèque.',
  },
  'playlist.loading': { en: 'Loading playlist…', fr: 'Chargement de la playlist…' },
  'playlist.trackCount.one': { en: '{count} track', fr: '{count} morceau' },
  'playlist.trackCount.other': { en: '{count} tracks', fr: '{count} morceaux' },
  'playlist.play': { en: 'Play', fr: 'Lire' },
  'playlist.shuffle': { en: 'Shuffle', fr: 'Aléatoire' },
  'playlist.navidromeUnavailable': {
    en: 'Navidrome is temporarily unavailable: only the track IDs in this playlist can be shown. Try again when the service is back.',
    fr: 'Navidrome est momentanément indisponible : seuls les identifiants des morceaux de cette playlist peuvent être affichés. Réessayez quand le service est rétabli.',
  },
  'playlist.tracksNotFoundTitle': { en: 'Tracks not found', fr: 'Morceaux introuvables' },
  'playlist.emptyTitle': { en: 'Empty playlist', fr: 'Playlist vide' },
  'playlist.tracksNotFoundDescription': {
    en: 'The tracks in this playlist are no longer available in Navidrome.',
    fr: 'Les morceaux de cette playlist ne sont plus disponibles dans Navidrome.',
  },
  'playlist.emptyDescription': {
    en: 'Add tracks from the library, your favorites or the queue with the “Add to a playlist” button.',
    fr: 'Ajoutez des morceaux depuis la bibliothèque, vos favoris ou la file d’attente avec le bouton « Ajouter à une playlist ».',
  },
  'playlist.reorderUnavailable': {
    en: 'The order cannot be changed until all tracks are resolved.',
    fr: 'L’ordre ne peut pas être modifié tant que certains morceaux ne sont pas résolus.',
  },
  'playlist.editTitle': { en: 'Edit playlist', fr: 'Modifier la playlist' },
  'playlist.descriptionHintEdit': {
    en: 'Leave empty to remove the description.',
    fr: 'Laissez vide pour retirer la description.',
  },

  // Queue
  'queue.eyebrow': { en: 'Playback', fr: 'Lecture' },
  'queue.title': { en: 'Queue', fr: 'File d’attente' },
  'queue.subtitle': {
    en: 'Tracks waiting to play in this session. Clearing the queue stops playback.',
    fr: 'Les morceaux en attente de lecture dans cette session. Vider la file arrête la lecture en cours.',
  },
  'queue.clearConfirm': { en: 'Clear the entire queue?', fr: 'Vider toute la file d’attente ?' },
  'queue.clear': { en: 'Clear queue', fr: 'Vider la file' },
  'queue.emptyTitle': { en: 'The queue is empty', fr: 'La file d’attente est vide' },
  'queue.emptyDescription': {
    en: 'Play an album, playlist or favorite to fill the queue.',
    fr: 'Lancez un album, une playlist ou un favori pour remplir la file de lecture.',
  },
  'queue.nowPlaying': { en: 'Now playing', fr: 'En lecture' },
  'queue.removeAria': { en: 'Remove {title} from queue', fr: 'Retirer {title} de la file' },
  'queue.remove': { en: 'Remove from queue', fr: 'Retirer de la file' },

  // Account
  'account.historyLoading': { en: 'Loading history…', fr: 'Chargement de l’historique…' },
  'account.historyError': {
    en: 'Unable to load your listening history right now.',
    fr: 'Impossible de charger l’historique d’écoute pour le moment.',
  },
  'account.historyEmptyTitle': {
    en: 'No listening history yet',
    fr: 'Aucune écoute enregistrée',
  },
  'account.historyEmptyDescription': {
    en: 'Tracks listened to at least halfway (or for 4 minutes) appear here.',
    fr: 'Les morceaux écoutés au moins à moitié (ou 4 minutes) apparaissent ici.',
  },
  'account.trackFallback': { en: 'Track', fr: 'Morceau' },
  'account.eyebrow': { en: 'Account', fr: 'Compte' },
  'account.title': { en: 'My account', fr: 'Mon compte' },
  'account.subtitle': {
    en: 'Your details, password and listening history. Each 7MI account has its own favorites, ratings and playlists.',
    fr: 'Vos informations, votre mot de passe et l’historique de vos écoutes. Chaque compte 7MI possède ses propres favoris, notes et playlists.',
  },
  'account.role': { en: 'Role', fr: 'Rôle' },
  'account.admin': { en: 'Administrator', fr: 'Administrateur' },
  'account.member': { en: 'Member', fr: 'Membre' },
  'account.created': { en: 'Account created', fr: 'Compte créé' },
  'account.lastLogin': { en: 'Last sign-in', fr: 'Dernière connexion' },
  'account.identifier': { en: 'Identifier', fr: 'Identifiant' },
  'account.secureSession': { en: 'Secure session', fr: 'Session sécurisée' },
  'account.secureSessionText': {
    en: 'The PWA uses an httpOnly, SameSite=Lax cookie. Signing out revokes the session in Core and clears local data for this account.',
    fr: 'La PWA utilise un cookie httpOnly et SameSite=Lax. Se déconnecter révoque la session côté Core et efface les données locales de ce compte.',
  },
  'account.changePassword': { en: 'Change password', fr: 'Changer de mot de passe' },
  'account.currentPassword': { en: 'Current password', fr: 'Mot de passe actuel' },
  'account.newPassword': { en: 'New password', fr: 'Nouveau mot de passe' },
  'account.passwordUpdated': {
    en: 'Password updated. Other sessions for this account have been revoked.',
    fr: 'Mot de passe mis à jour. Les autres sessions de ce compte ont été révoquées.',
  },
  'account.updatePassword': { en: 'Update password', fr: 'Mettre à jour le mot de passe' },
  'account.recentHistory': { en: 'Recent history', fr: 'Historique récent' },

  // Settings
  'settings.quality.original.label': { en: 'Original', fr: 'Original' },
  'settings.quality.original.detail': {
    en: 'The file as-is, without transcoding (maximum quality).',
    fr: 'Le fichier tel quel, sans transcodage (qualité maximale).',
  },
  'settings.quality.320.detail': { en: 'MP3 320 kbps transcode.', fr: 'Transcodage MP3 320 kbps.' },
  'settings.quality.192.detail': {
    en: 'MP3 192 kbps transcode, lighter.',
    fr: 'Transcodage MP3 192 kbps, plus léger.',
  },
  'settings.quality.128.detail': {
    en: 'MP3 128 kbps transcode, ideal on mobile networks.',
    fr: 'Transcodage MP3 128 kbps, idéal en réseau mobile.',
  },
  'settings.eyebrow': { en: 'Preferences', fr: 'Préférences' },
  'settings.title': { en: 'Playback settings', fr: 'Réglages de lecture' },
  'settings.subtitle': {
    en: 'These settings are saved to your 7MI account and apply to all your devices.',
    fr: 'Ces réglages sont enregistrés sur votre compte 7MI et s’appliquent à tous vos appareils.',
  },
  'settings.saving': { en: 'Saving…', fr: 'Enregistrement…' },
  'settings.saved': { en: 'Saved automatically', fr: 'Enregistré automatiquement' },
  'settings.loading': { en: 'Loading preferences…', fr: 'Chargement des préférences…' },
  'settings.loadError': { en: 'Unable to load your preferences.', fr: 'Impossible de charger vos préférences.' },
  'settings.saveError': {
    en: 'The last change could not be saved.',
    fr: 'La dernière modification n’a pas pu être enregistrée.',
  },
  'settings.qualityHeading': { en: 'Playback quality', fr: 'Qualité de lecture' },
  'settings.qualityDescription': {
    en: 'Core asks Navidrome to transcode the stream on the fly. “Original” favors fidelity; lower bitrates save bandwidth.',
    fr: 'Le Core demande à Navidrome de transcoder le flux à la volée. Le choix « Original » privilégie la fidélité ; les débits réduits économisent la bande passante.',
  },
  'settings.maxBitrate': { en: 'Maximum bitrate', fr: 'Débit maximal' },
  'settings.historyHeading': { en: 'History and scrobbling', fr: 'Historique et scrobbling' },
  'settings.historyDescription': {
    en: 'When scrobbling is enabled, a track is recorded in your history and sent to Navidrome once half its duration is reached (4 minutes maximum).',
    fr: 'Quand le scrobbling est activé, un morceau est enregistré dans votre historique et transmis à Navidrome dès que la moitié de sa durée est atteinte (4 minutes maximum).',
  },
  'settings.autoScrobble': { en: 'Automatic scrobbling', fr: 'Scrobbling automatique' },
  'settings.autoScrobbleDetail': {
    en: 'Record listens in my history.',
    fr: 'Enregistrer les écoutes dans mon historique.',
  },
  'settings.enhancementsHeading': { en: 'Listening experience', fr: 'Expérience d’écoute' },
  'settings.enhancementsDescription': {
    en: 'Gapless dual-deck playback runs through Web Audio. Crossfade blends the end of a track into the next; ReplayGain normalizes loudness from track metadata when available.',
    fr: 'La lecture gapless sur double deck passe par Web Audio. Le fondu enchaîné mixe la fin d’un morceau avec le suivant ; ReplayGain normalise le volume à partir des métadonnées du morceau quand elles sont disponibles.',
  },
  'settings.crossfade': { en: 'Crossfade', fr: 'Fondu enchaîné' },
  'settings.crossfadeHint': {
    en: '0 s keeps the automatic gapless handoff (about 0.12 s overlap). Higher values start the next track earlier and fade between decks.',
    fr: '0 s conserve la transition gapless automatique (environ 0,12 s de recouvrement). Une valeur plus élevée lance le morceau suivant plus tôt et fond les deux decks l’un dans l’autre.',
  },
  'settings.replayGain': { en: 'ReplayGain', fr: 'ReplayGain' },
  'settings.replayGainHint': {
    en: 'Applies the track or album gain through a Web Audio gain node and avoids clipping using the declared peak.',
    fr: 'Applique le gain morceau ou album via un nœud de gain Web Audio et évite l’écrêtage grâce au pic déclaré.',
  },
  'settings.replayGain.off': { en: 'Off (original loudness)', fr: 'Désactivé (volume d’origine)' },
  'settings.replayGain.track': { en: 'Per-track gain', fr: 'Gain par morceau' },
  'settings.replayGain.album': { en: 'Per-album gain', fr: 'Gain par album' },
  'settings.eqHeading': { en: '10-band equalizer', fr: 'Égaliseur 10 bandes' },
  'settings.eqDescription': {
    en: 'Peaking filters from 32 Hz to 16 kHz connected in a Web Audio chain before the master volume. Bands are saved to your account.',
    fr: 'Filtres peaking de 32 Hz à 16 kHz chaînés en Web Audio avant le volume maître. Les bandes sont enregistrées sur votre compte.',
  },
  'settings.eqEnabled': { en: 'Enable equalizer', fr: 'Activer l’égaliseur' },
  'settings.eqEnabledDetail': { en: 'Processed locally', fr: 'Traité localement' },
  'settings.eqBandAria': { en: 'Equalizer {frequency} Hz', fr: 'Égaliseur {frequency} Hz' },
  'settings.eqPresetFlat': { en: 'Flat', fr: 'Plat' },
  'settings.eqPresetBass': { en: 'Bass boost', fr: 'Basses renforcées' },
  'settings.eqPresetVocal': { en: 'Vocal', fr: 'Voix' },
  'settings.eqReset': { en: 'Reset', fr: 'Réinitialiser' },
  'settings.shortcuts': {
    en: 'Keyboard: Space toggles play/pause, ←/→ seek ±5 s. Media keys and lock-screen controls use the Media Session API.',
    fr: 'Clavier : Espace coupe/relance la lecture, ←/→ déplacent de ±5 s. Les touches multimédias et l’écran verrouillé passent par la Media Session API.',
  },
  'settings.offlineHeading': { en: 'Offline cache', fr: 'Cache hors ligne' },
  'settings.offlineDescription': {
    en: 'Library data and downloaded tracks are stored per account in IndexedDB; favorites, ratings and scrobbles made offline are queued and replayed when Core is reachable again. The service worker also caches the app shell, artwork, lyrics and the next three tracks. Signing out clears all local data.',
    fr: 'Les données de la bibliothèque et les morceaux téléchargés sont stockés par compte dans IndexedDB ; les favoris, notes et scrobbles effectués hors ligne sont mis en file et rejoués dès que le Core redevient joignable. Le service worker met aussi en cache la coque, les pochettes, les paroles et les trois morceaux suivants. La déconnexion efface toutes les données locales.',
  },
  'settings.languageHeading': { en: 'Language', fr: 'Langue' },
  'settings.languageDescription': {
    en: 'Choose the interface language. English is the default; French remains available as a secondary language.',
    fr: 'Choisissez la langue de l’interface. L’anglais est la langue par défaut ; le français reste disponible comme langue secondaire.',
  },
  'settings.themeHeading': { en: 'Appearance and 2DIN theme', fr: 'Apparence et thème 2DIN' },
  'settings.themeDescription': {
    en: 'Switch between the studio interface and the Pioneer-inspired 2DIN theme. Car mode is a full-screen faceplate with large touch controls.',
    fr: 'Basculez entre l’interface studio et le thème 2DIN inspiré Pioneer. Le mode voiture est une façade plein écran avec de grandes commandes tactiles.',
  },
  'settings.openCarMode': { en: 'Open car mode', fr: 'Ouvrir le mode voiture' },
  'settings.themeStudio': { en: 'Studio', fr: 'Studio' },
  'settings.themePioneer': { en: 'Pioneer 2DIN', fr: 'Pioneer 2DIN' },
  'settings.tintLabel': { en: 'Display tint (15 variants)', fr: 'Teinte de l’écran (15 variantes)' },
  'settings.oelClipLabel': { en: 'OEL clip (car mode)', fr: 'Clip OEL (mode voiture)' },
  'settings.performanceLabel': { en: 'Performance mode', fr: 'Mode de performance' },
  'settings.pioneerPulse': { en: 'PULSE', fr: 'PULSE' },
  'settings.pioneerPulseDetail': { en: 'Spectrum bars (car mode)', fr: 'Barres de spectre (mode voiture)' },
  'settings.pioneerAnimations': { en: 'OEL animations', fr: 'Animations OEL' },
  'settings.pioneerAnimationsDetail': { en: 'Allow clip playback (car mode)', fr: 'Autoriser les clips (mode voiture)' },
  'settings.pioneerDim': { en: 'DIM', fr: 'DIM' },
  'settings.pioneerDimDetail': { en: 'Dimmer display', fr: 'Baisser la luminosité' },
  'settings.languageLabel': { en: 'Interface language', fr: 'Langue de l’interface' },
  'settings.languageEnglish': { en: 'English', fr: 'Anglais' },
  'settings.languageFrench': { en: 'French', fr: 'Français' },
  'settings.comingSoon': { en: 'Coming soon', fr: 'À venir' },
  'settings.comingSoonText': {
    en: 'Synchronized lyrics, the equalizer and offline cache management will be added in later phases. Preferences are stored server-side in Core SQLite, with one key per user.',
    fr: 'Les paroles synchronisées, l’égaliseur et la gestion du cache hors ligne seront ajoutés dans les phases ultérieures. Les préférences sont stockées côté Core dans SQLite, avec une clé par utilisateur.',
  },

  // Admin
  'nav.requests': { en: 'Requests', fr: 'Demandes' },
  'requests.eyebrow': { en: 'Music requests', fr: 'Demandes de musique' },
  'requests.title': { en: 'My requests', fr: 'Mes demandes' },
  'requests.subtitle': {
    en: 'Albums you asked for, until they reach the library.',
    fr: 'Les albums que vous avez demandés, jusqu’à leur arrivée dans la bibliothèque.',
  },
  'requests.find': { en: 'Find an album', fr: 'Chercher un album' },
  'requests.loading': { en: 'Loading requests…', fr: 'Chargement des demandes…' },
  'requests.emptyTitle': { en: 'No requests yet', fr: 'Aucune demande' },
  'requests.emptyDescription': {
    en: 'Search for an album: if it is not in the library, you can request it.',
    fr: 'Cherchez un album : s’il n’est pas dans la bibliothèque, vous pourrez le demander.',
  },
  'requests.listen': { en: 'Listen', fr: 'Écouter' },
  'requests.listenAria': { en: 'Listen to {title}', fr: 'Écouter {title}' },
  'requests.request': { en: 'Request', fr: 'Demander' },
  'requests.requestAria': { en: 'Request {title}', fr: 'Demander {title}' },
  'requests.cancel': { en: 'Cancel', fr: 'Annuler' },
  'requests.cancelConfirm': {
    en: 'Cancel your request for “{title}”?',
    fr: 'Annuler votre demande pour « {title} » ?',
  },
  'requests.state.pending_approval': { en: 'Awaiting approval', fr: 'À valider' },
  'requests.state.requested': { en: 'Searching', fr: 'Recherche en cours' },
  'requests.state.processing': { en: 'Downloading', fr: 'Téléchargement' },
  'requests.state.available': { en: 'Available', fr: 'Disponible' },
  'requests.state.failed': { en: 'Failed', fr: 'Échec' },
  'requests.state.rejected': { en: 'Declined', fr: 'Refusée' },
  'requests.state.cancelled': { en: 'Cancelled', fr: 'Annulée' },
  'requests.quota.active': {
    en: '{used} of {limit} requests in progress',
    fr: '{used} demande(s) en cours sur {limit}',
  },
  'requests.quota.day': {
    en: '{used} of {limit} requests in the last 24 hours',
    fr: '{used} demande(s) sur {limit} ces dernières 24 h',
  },
  'requests.quota.week': {
    en: '{used} of {limit} requests in the last 7 days',
    fr: '{used} demande(s) sur {limit} ces 7 derniers jours',
  },
  'requests.needsApproval': {
    en: 'An administrator approves each request before it is sent.',
    fr: 'Un administrateur valide chaque demande avant son envoi.',
  },
  'requests.adminOnly': {
    en: 'Only administrators can request music.',
    fr: 'Seuls les administrateurs peuvent demander de la musique.',
  },
  'requests.notConfigured': {
    en: 'Requests are off: Lidarr is not connected.',
    fr: 'Les demandes sont désactivées : Lidarr n’est pas connecté.',
  },
  'requests.notConfiguredAdmin': {
    en: 'Requests are off: set LIDARR_URL and LIDARR_API_KEY on the server, then restart 7MI Core.',
    fr: 'Les demandes sont désactivées : renseignez LIDARR_URL et LIDARR_API_KEY sur le serveur, puis redémarrez 7MI Core.',
  },
  'requests.error.lidarr_unreachable': {
    en: 'Lidarr is not responding. The request will be sent again automatically.',
    fr: 'Lidarr ne répond pas. La demande sera renvoyée automatiquement.',
  },
  'requests.error.lidarr_not_found': {
    en: 'Lidarr does not know this album yet.',
    fr: 'Lidarr ne connaît pas encore cet album.',
  },
  'requests.error.lidarr_misconfigured': {
    en: 'Lidarr has no quality profile or accessible music folder.',
    fr: 'Lidarr n’a pas de profil de qualité ou de dossier de musique accessible.',
  },
  'requests.error.lidarr_rejected': {
    en: 'Lidarr refused this album.',
    fr: 'Lidarr a refusé cet album.',
  },
  'requests.error.download_failed': {
    en: 'The download failed.',
    fr: 'Le téléchargement a échoué.',
  },
  'requests.error.import_blocked': {
    en: 'Downloaded, but Lidarr needs an administrator to finish the import.',
    fr: 'Téléchargé, mais un administrateur doit terminer l’import dans Lidarr.',
  },
  'requests.error.removed_from_lidarr': {
    en: 'This album was removed from Lidarr.',
    fr: 'Cet album a été retiré de Lidarr.',
  },
  'requests.error.quota_exceeded': {
    en: 'You have reached your request limit.',
    fr: 'Vous avez atteint votre limite de demandes.',
  },
  'requests.error.already_requested': {
    en: 'You already requested this album.',
    fr: 'Vous avez déjà demandé cet album.',
  },
  'requests.error.already_available': {
    en: 'This album is already in the library.',
    fr: 'Cet album est déjà dans la bibliothèque.',
  },
  'requests.error.already_downloading': {
    en: 'This album is already downloading.',
    fr: 'Cet album est déjà en cours de téléchargement.',
  },
  'requests.error.musicbrainz_unreachable': {
    en: 'MusicBrainz is busy. Try again in a moment.',
    fr: 'MusicBrainz est surchargé. Réessayez dans un instant.',
  },
  'requests.error.too_many_attempts': {
    en: 'Too many searches. Wait a minute and try again.',
    fr: 'Trop de recherches. Patientez une minute et réessayez.',
  },
  'admin.tab.requests': { en: 'Requests', fr: 'Demandes' },
  'admin.requests.filter': { en: 'Filter by status', fr: 'Filtrer par statut' },
  'admin.requests.all': { en: 'All requests', fr: 'Toutes les demandes' },
  'admin.requests.emptyTitle': { en: 'No requests', fr: 'Aucune demande' },
  'admin.requests.approve': { en: 'Approve', fr: 'Valider' },
  'admin.requests.reject': { en: 'Decline', fr: 'Refuser' },
  'admin.requests.retry': { en: 'Retry', fr: 'Relancer' },
  'admin.requests.cancel': { en: 'Cancel', fr: 'Annuler' },
  'admin.requests.cancelConfirm': {
    en: 'Cancel “{title}” for everyone who requested it?',
    fr: 'Annuler « {title} » pour tous ses demandeurs ?',
  },
  'admin.requests.by': { en: 'Requested by {names}', fr: 'Demandé par {names}' },
  'admin.requests.settings': { en: 'Request settings', fr: 'Réglages des demandes' },
  'admin.requests.requireApproval': {
    en: 'Approve member requests',
    fr: 'Valider les demandes des membres',
  },
  'admin.requests.requireApprovalHint': {
    en: 'Off: requests go straight to Lidarr. Administrators never need approval.',
    fr: 'Désactivé : les demandes partent directement dans Lidarr. Les admins n’ont jamais besoin d’accord.',
  },
  'admin.requests.adminOnly': {
    en: 'Administrators only',
    fr: 'Réservé aux administrateurs',
  },
  'admin.requests.adminOnlyHint': {
    en: 'Members can no longer request music.',
    fr: 'Les membres ne peuvent plus demander de musique.',
  },
  'admin.requests.adminOnlyForced': {
    en: 'Set by APP_REQUESTS_ADMIN_ONLY on the server.',
    fr: 'Imposé par APP_REQUESTS_ADMIN_ONLY sur le serveur.',
  },
  'admin.requests.quotaPeriod': { en: 'What the quota limits', fr: 'Ce que limite le quota' },
  'admin.requests.quotaPeriodHint': {
    en: 'The number is set for each account in the Users tab.',
    fr: 'Le nombre se règle pour chaque compte dans l’onglet Utilisateurs.',
  },
  'admin.requests.quota.active': {
    en: 'Requests in progress at once',
    fr: 'Demandes en cours en même temps',
  },
  'admin.requests.quota.day': { en: 'New requests per 24 hours', fr: 'Nouvelles demandes par 24 h' },
  'admin.requests.quota.week': { en: 'New requests per 7 days', fr: 'Nouvelles demandes par 7 jours' },
  'admin.requests.quality': { en: 'Quality profile', fr: 'Profil de qualité' },
  'admin.requests.metadata': { en: 'Metadata profile', fr: 'Profil de métadonnées' },
  'admin.requests.rootFolder': { en: 'Music folder', fr: 'Dossier de musique' },
  'admin.requests.lidarrDefault': { en: 'First one in Lidarr', fr: 'Le premier de Lidarr' },
  'admin.requests.newArtistsOnly': {
    en: 'Used when 7MI adds a new artist to Lidarr.',
    fr: 'Utilisé quand 7MI ajoute un nouvel artiste dans Lidarr.',
  },
  'admin.requests.freeSpace': { en: '{size} free', fr: '{size} libres' },
  'admin.requests.testing': { en: 'Testing the connection…', fr: 'Test de la connexion…' },
  'admin.requests.connected': {
    en: 'Lidarr {version} connected · {count} in queue',
    fr: 'Lidarr {version} connecté · {count} en file',
  },
  'admin.requests.connectionFailed': {
    en: 'Lidarr is not responding: {error}',
    fr: 'Lidarr ne répond pas : {error}',
  },
  'admin.requests.test': { en: 'Test connection', fr: 'Tester la connexion' },
  'admin.tempPassword.title': { en: 'Temporary password', fr: 'Mot de passe temporaire' },
  'admin.tempPassword.description': {
    en: 'This password is shown only once. Share it with the user through a secure channel.',
    fr: 'Ce mot de passe n’est affiché qu’une seule fois. Communiquez-le à l’utilisateur par un canal sûr.',
  },
  'admin.tempPassword.shared': {
    en: 'I have shared the password',
    fr: 'J’ai transmis le mot de passe',
  },
  'admin.tempPassword.accountNotice': {
    en: 'Account @{username}. A password change will be required on first sign-in.',
    fr: 'Compte @{username}. Le changement de mot de passe sera obligatoire à la première connexion.',
  },
  'admin.tempPassword.genericNotice': {
    en: 'A password change will be required on next sign-in.',
    fr: 'Le changement de mot de passe sera obligatoire à la prochaine connexion.',
  },
  'admin.tempPassword.copied': { en: 'Copied', fr: 'Copié' },
  'admin.tempPassword.copy': { en: 'Copy', fr: 'Copier' },
  'admin.createUser.title': { en: 'New user', fr: 'Nouvel utilisateur' },
  'admin.createUser.description': {
    en: 'Create a local account. Without a password, a temporary password is generated.',
    fr: 'Créez un compte local. Sans mot de passe, un mot de passe temporaire est généré.',
  },
  'admin.createUser.submit': { en: 'Create account', fr: 'Créer le compte' },
  'admin.usernameHint': {
    en: '3 to 32 characters: letters, digits, . _ -',
    fr: '3 à 32 caractères : lettres, chiffres, . _ -',
  },
  'admin.role': { en: 'Role', fr: 'Rôle' },
  'admin.member': { en: 'Member', fr: 'Membre' },
  'admin.administrator': { en: 'Administrator', fr: 'Administrateur' },
  'admin.requestQuota': { en: 'Request quota', fr: 'Quota de demandes' },
  'admin.requestQuotaHint': { en: 'Optional; empty = unlimited', fr: 'Optionnel ; vide = illimité' },
  'admin.requestQuotaHintEdit': { en: 'Empty = unlimited', fr: 'Vide = illimité' },
  'admin.unlimited': { en: 'Unlimited', fr: 'Illimité' },
  'admin.initialPassword': { en: 'Initial password', fr: 'Mot de passe initial' },
  'admin.initialPasswordHint': {
    en: 'Leave empty to generate a temporary password (change required on sign-in).',
    fr: 'Laissez vide pour générer un mot de passe temporaire (changement obligatoire à la connexion).',
  },
  'admin.passwordMinPlaceholder': { en: 'At least 8 characters', fr: '8 caractères minimum' },
  'admin.passwordMinNotice': {
    en: 'The password must contain at least 8 characters.',
    fr: 'Le mot de passe doit contenir au moins 8 caractères.',
  },
  'admin.missingUser': { en: 'Missing user', fr: 'Utilisateur manquant' },
  'admin.accountUpdated': { en: 'Account @{username} updated.', fr: 'Compte @{username} mis à jour.' },
  'admin.editUserTitle': { en: 'Edit @{username}', fr: 'Modifier @{username}' },
  'admin.editUserFallbackTitle': { en: 'Edit user', fr: 'Modifier l’utilisateur' },
  'admin.displayNameHintEdit': {
    en: 'Leave empty to remove the display name.',
    fr: 'Laisser vide pour retirer le nom affiché.',
  },
  'admin.accountActive': { en: 'Active account', fr: 'Compte actif' },
  'admin.accountActiveSelf': {
    en: 'You cannot deactivate your own account.',
    fr: 'Vous ne pouvez pas désactiver votre propre compte.',
  },
  'admin.accountActiveOther': {
    en: 'A deactivated account can no longer sign in; its sessions are revoked.',
    fr: 'Un compte désactivé ne peut plus se connecter ; ses sessions sont révoquées.',
  },
  'admin.resetPasswordSuccess': {
    en: 'Password reset for @{username}.',
    fr: 'Mot de passe réinitialisé pour @{username}.',
  },
  'admin.revokeSessionsSuccess.one': {
    en: '{count} session revoked for @{username}.',
    fr: '{count} session révoquée pour @{username}.',
  },
  'admin.revokeSessionsSuccess.other': {
    en: '{count} sessions revoked for @{username}.',
    fr: '{count} sessions révoquées pour @{username}.',
  },
  'admin.accountDeactivated': {
    en: 'Account @{username} deactivated.',
    fr: 'Compte @{username} désactivé.',
  },
  'admin.accountReactivated': {
    en: 'Account @{username} reactivated.',
    fr: 'Compte @{username} réactivé.',
  },
  'admin.accountDeleted': {
    en: 'Account @{username} deleted (deactivated, sessions revoked).',
    fr: 'Compte @{username} supprimé (désactivé, sessions révoquées).',
  },
  'admin.accountCreated': { en: 'Account @{username} created.', fr: 'Compte @{username} créé.' },
  'admin.users.searchPlaceholder': {
    en: 'Search by name or username…',
    fr: 'Rechercher un nom ou un identifiant…',
  },
  'admin.users.searchAria': { en: 'Search for a user', fr: 'Rechercher un utilisateur' },
  'admin.users.filterRole': { en: 'Filter by role', fr: 'Filtrer par rôle' },
  'admin.users.allRoles': { en: 'All roles', fr: 'Tous les rôles' },
  'admin.users.administrators': { en: 'Administrators', fr: 'Administrateurs' },
  'admin.users.members': { en: 'Members', fr: 'Membres' },
  'admin.users.filterStatus': { en: 'Filter by status', fr: 'Filtrer par statut' },
  'admin.users.allStatuses': { en: 'All statuses', fr: 'Tous les statuts' },
  'admin.users.activeStatus': { en: 'Active', fr: 'Actifs' },
  'admin.users.inactiveStatus': { en: 'Inactive', fr: 'Inactifs' },
  'admin.users.refreshAria': { en: 'Refresh users', fr: 'Rafraîchir les utilisateurs' },
  'admin.users.refreshTitle': { en: 'Refresh', fr: 'Rafraîchir' },
  'admin.users.new': { en: 'New user', fr: 'Nouvel utilisateur' },
  'admin.users.closeNotice': { en: 'Close', fr: 'Fermer' },
  'admin.users.loading': { en: 'Loading users…', fr: 'Chargement des utilisateurs…' },
  'admin.users.emptyTitle': { en: 'No users found', fr: 'Aucun utilisateur trouvé' },
  'admin.users.emptyDescription': {
    en: 'Adjust your filters or create a new account.',
    fr: 'Modifiez vos filtres ou créez un nouveau compte.',
  },
  'admin.users.you': { en: 'you', fr: 'vous' },
  'admin.users.adminBadge': { en: 'admin', fr: 'admin' },
  'admin.users.memberBadge': { en: 'member', fr: 'membre' },
  'admin.users.activeBadge': { en: 'active', fr: 'actif' },
  'admin.users.inactiveBadge': { en: 'inactive', fr: 'inactif' },
  'admin.users.mustChangePassword': { en: 'password change due', fr: 'mdp à changer' },
  'admin.users.meta': {
    en: 'Created {created} · Last sign-in {lastLogin} · {sessions} active · {quota}',
    fr: 'Créé {created} · Dernière connexion {lastLogin} · {sessions} active · {quota}',
  },
  'admin.users.metaNoQuota': {
    en: 'Created {created} · Last sign-in {lastLogin} · {sessions} active',
    fr: 'Créé {created} · Dernière connexion {lastLogin} · {sessions} active',
  },
  'admin.users.never': { en: 'never', fr: 'jamais' },
  'admin.users.sessionCount.one': { en: '{count} session', fr: '{count} session' },
  'admin.users.sessionCount.other': { en: '{count} sessions', fr: '{count} sessions' },
  'admin.users.quota': { en: 'quota {quota}', fr: 'quota {quota}' },
  'admin.users.edit': { en: 'Edit', fr: 'Modifier' },
  'admin.users.resetPassword': { en: 'Reset password', fr: 'Réinitialiser MDP' },
  'admin.users.revokeSessions': { en: 'Revoke sessions', fr: 'Révoquer sessions' },
  'admin.users.deactivate': { en: 'Deactivate', fr: 'Désactiver' },
  'admin.users.reactivate': { en: 'Reactivate', fr: 'Réactiver' },
  'admin.users.delete': { en: 'Delete', fr: 'Supprimer' },
  'admin.users.resetPasswordConfirm': {
    en: 'Reset the password for @{username}? A temporary password will be generated and all their sessions will be revoked.',
    fr: 'Réinitialiser le mot de passe de @{username} ? Un mot de passe temporaire sera généré et toutes ses sessions seront révoquées.',
  },
  'admin.users.revokeSessionsConfirm': {
    en: 'Revoke all sessions for @{username}?',
    fr: 'Révoquer toutes les sessions de @{username} ?',
  },
  'admin.users.deactivateTitleSelf': {
    en: 'You cannot deactivate your own account',
    fr: 'Impossible de désactiver votre propre compte',
  },
  'admin.users.deactivateConfirm': {
    en: 'Deactivate account @{username}?',
    fr: 'Désactiver le compte @{username} ?',
  },
  'admin.users.deleteTitleSelf': {
    en: 'You cannot delete your own account',
    fr: 'Impossible de supprimer votre propre compte',
  },
  'admin.users.deleteConfirm': {
    en: 'Delete account @{username}? The account will be deactivated and its sessions revoked.',
    fr: 'Supprimer le compte @{username} ? Le compte sera désactivé et ses sessions révoquées.',
  },
  'admin.sessions.revokedNotice': {
    en: 'Session for @{username} revoked.',
    fr: 'Session de @{username} révoquée.',
  },
  'admin.sessions.count.one': {
    en: '{count} active session. Expired sessions are cleaned up automatically.',
    fr: '{count} session active. Les sessions expirées sont nettoyées automatiquement.',
  },
  'admin.sessions.count.other': {
    en: '{count} active sessions. Expired sessions are cleaned up automatically.',
    fr: '{count} sessions actives. Les sessions expirées sont nettoyées automatiquement.',
  },
  'admin.sessions.loading': { en: 'Loading sessions…', fr: 'Chargement des sessions…' },
  'admin.sessions.emptyTitle': { en: 'No active sessions', fr: 'Aucune session active' },
  'admin.sessions.emptyDescription': {
    en: 'Open sessions on the PWA or Tauri clients appear here.',
    fr: 'Les sessions ouvertes sur la PWA ou les clients Tauri apparaissent ici.',
  },
  'admin.sessions.meta': {
    en: 'Created {created} · Last activity {lastSeen} · Expires {expires}',
    fr: 'Créée {created} · Dernière activité {lastSeen} · Expire {expires}',
  },
  'admin.sessions.unknownIp': { en: 'Unknown IP', fr: 'IP inconnue' },
  'admin.sessions.unknownClient': { en: 'Unknown client', fr: 'Client inconnu' },
  'admin.sessions.revoke': { en: 'Revoke', fr: 'Révoquer' },
  'admin.sessions.revokeConfirm': {
    en: 'Revoke the session for @{username}?',
    fr: 'Révoquer la session de @{username} ?',
  },
  'admin.system.config.environment': { en: 'Environment', fr: 'Environnement' },
  'admin.system.config.bind': { en: 'Listen address', fr: 'Adresse d’écoute' },
  'admin.system.config.base_url': { en: 'Public URL', fr: 'URL publique' },
  'admin.system.config.database_url': { en: 'Database', fr: 'Base de données' },
  'admin.system.config.cache_dir': { en: 'Cache directory', fr: 'Dossier de cache' },
  'admin.system.config.secure_cookies': { en: 'Secure cookies', fr: 'Cookies Secure' },
  'admin.system.config.allowed_origins': { en: 'Allowed origins', fr: 'Origines autorisées' },
  'admin.system.config.session_ttl_days': { en: 'Session duration (days)', fr: 'Durée de session (jours)' },
  'admin.system.config.setup_token_configured': {
    en: 'Setup token configured',
    fr: 'Jeton de setup configuré',
  },
  'admin.system.config.registration_enabled': {
    en: 'Public registration',
    fr: 'Inscription publique',
  },
  'admin.system.config.requests_admin_only': {
    en: 'Admin-only requests',
    fr: 'Demandes réservées aux admins',
  },
  'admin.system.config.navidrome_url': { en: 'Navidrome URL', fr: 'URL Navidrome' },
  'admin.system.config.navidrome_service_username': {
    en: 'Navidrome service account',
    fr: 'Compte de service Navidrome',
  },
  'admin.system.config.navidrome_service_password_configured': {
    en: 'Service password configured',
    fr: 'Mot de passe de service configuré',
  },
  'admin.system.config.navidrome_client_name': {
    en: 'OpenSubsonic client name',
    fr: 'Nom du client OpenSubsonic',
  },
  'admin.system.config.lidarr_url': { en: 'Lidarr URL', fr: 'URL Lidarr' },
  'admin.system.config.lidarr_api_key_configured': {
    en: 'Lidarr API key configured',
    fr: 'Clé API Lidarr configurée',
  },
  'admin.system.config.musicbrainz_url': {
    en: 'MusicBrainz URL',
    fr: 'URL MusicBrainz',
  },
  'admin.system.config.musicbrainz_user_agent': {
    en: 'MusicBrainz User-Agent',
    fr: 'User-Agent MusicBrainz',
  },
  'admin.system.config.coverart_url': { en: 'Cover Art Archive URL', fr: 'URL Cover Art Archive' },
  'admin.system.config.lrclib_url': { en: 'LRCLIB URL', fr: 'URL LRCLIB' },
  'admin.system.yes': { en: 'yes', fr: 'oui' },
  'admin.system.no': { en: 'no', fr: 'non' },
  'admin.system.cacheCleared': {
    en: 'Cache cleared: {files} file(s) deleted, {size} freed.',
    fr: 'Cache vidé : {files} fichier(s) supprimé(s), {size} libérés.',
  },
  'admin.system.scanRequested': {
    en: 'Navidrome library scan requested.',
    fr: 'Scan de la bibliothèque Navidrome demandé.',
  },
  'admin.system.searchReindex': { en: 'Reindex search', fr: 'Réindexer la recherche' },
  'admin.system.searchReindexConfirm': {
    en: 'Rebuild the local FTS5 search index from Navidrome?',
    fr: 'Reconstruire l’index de recherche FTS5 local depuis Navidrome ?',
  },
  'admin.system.searchIndexed': {
    en: 'FTS5 index: {count} items',
    fr: 'Index FTS5 : {count} éléments',
  },
  'admin.system.searchReindexed': {
    en: 'Search index rebuilt: {items} items indexed.',
    fr: 'Index de recherche reconstruit : {items} éléments indexés.',
  },
  'admin.system.loading': { en: 'Loading system status…', fr: 'Chargement de l’état du système…' },
  'admin.system.overallStatus': { en: 'Overall status:', fr: 'État global :' },
  'admin.system.phase': { en: 'phase', fr: 'phase' },
  'admin.system.clearCacheConfirm': {
    en: 'Clear the artwork and lyrics cache?',
    fr: 'Vider le cache des pochettes et des paroles ?',
  },
  'admin.system.clearCache': { en: 'Clear cache', fr: 'Vider le cache' },
  'admin.system.scanConfirm': { en: 'Start a Navidrome library scan?', fr: 'Lancer un scan de la bibliothèque Navidrome ?' },
  'admin.system.scan': { en: 'Scan Navidrome', fr: 'Scanner Navidrome' },
  'admin.system.stat.uptime': { en: 'Uptime', fr: 'Disponibilité' },
  'admin.system.stat.users': { en: 'Users', fr: 'Utilisateurs' },
  'admin.system.stat.activeSessions': { en: 'Active sessions', fr: 'Sessions actives' },
  'admin.system.stat.cache': { en: 'Cache', fr: 'Cache' },
  'admin.system.adminCount': { en: '{count} admin', fr: '{count} admin' },
  'admin.system.cacheFiles.one': { en: '{count} file · {size}', fr: '{count} fichier · {size}' },
  'admin.system.cacheFiles.other': { en: '{count} files · {size}', fr: '{count} fichiers · {size}' },
  'admin.system.integrationChecks': {
    en: 'Integration checks',
    fr: 'Vérifications des intégrations',
  },
  'admin.system.sqlite': { en: 'SQLite database', fr: 'Base SQLite' },
  'admin.system.notConfigured': { en: 'Service not configured', fr: 'Service non configuré' },
  'admin.system.effectiveConfig': { en: 'Effective configuration', fr: 'Configuration effective' },
  'admin.audit.range': {
    en: 'Audit log — {from} to {to}',
    fr: 'Journal d’audit — {from} à {to}',
  },
  'admin.audit.loading': { en: 'Loading audit log…', fr: 'Chargement du journal d’audit…' },
  'admin.audit.emptyTitle': { en: 'No audit entries', fr: 'Aucune entrée d’audit' },
  'admin.audit.emptyDescription': {
    en: 'Sign-ins, account creations and administration actions are recorded here.',
    fr: 'Les connexions, créations de comptes et actions d’administration sont consignées ici.',
  },
  'admin.audit.systemActor': { en: 'system', fr: 'système' },
  'admin.audit.details': { en: 'Details', fr: 'Détails' },
  'admin.audit.offset': { en: 'Offset {offset}', fr: 'Décalage {offset}' },
  'admin.accessDenied': { en: 'Access denied', fr: 'Accès refusé' },
  'admin.restricted': {
    en: 'This section is reserved for administrators.',
    fr: 'Cette section est réservée aux administrateurs.',
  },
  'admin.tab.users': { en: 'Users', fr: 'Utilisateurs' },
  'admin.tab.sessions': { en: 'Sessions', fr: 'Sessions' },
  'admin.tab.system': { en: 'System', fr: 'Système' },
  'admin.tab.audit': { en: 'Audit', fr: 'Audit' },
  'admin.eyebrow': { en: 'Administration', fr: 'Administration' },
  'admin.title': { en: 'Admin console', fr: 'Console d’administration' },
  'admin.subtitle': {
    en: 'Manage accounts, sessions, integration status and the audit log. All routes are protected in Core.',
    fr: 'Gérez les comptes, les sessions, l’état des intégrations et le journal d’audit. Toutes les routes sont protégées côté Core.',
  },

  // Phase 5 — notifications, imports, hors ligne
  'notifications.aria': { en: 'Notifications', fr: 'Notifications' },
  'notifications.title': { en: 'Notifications', fr: 'Notifications' },
  'notifications.markAllRead': { en: 'Mark all as read', fr: 'Tout marquer comme lu' },
  'notifications.clear': { en: 'Clear all', fr: 'Tout effacer' },
  'notifications.clearConfirm': {
    en: 'Delete all notifications?',
    fr: 'Supprimer toutes les notifications ?',
  },
  'notifications.loading': { en: 'Loading notifications…', fr: 'Chargement des notifications…' },
  'notifications.error': {
    en: 'Unable to load notifications.',
    fr: 'Impossible de charger les notifications.',
  },
  'notifications.emptyTitle': { en: 'No notifications', fr: 'Aucune notification' },
  'notifications.emptyDescription': {
    en: 'Request updates, new releases from followed artists and import results appear here.',
    fr: 'Les mises à jour de demandes, les sorties d’artistes suivis et les résultats d’import apparaissent ici.',
  },
  'notifications.unread': { en: 'Unread', fr: 'Non lue' },
  'notifications.deleteAria': { en: 'Delete notification', fr: 'Supprimer la notification' },
  'admin.system.config.staging_dir': { en: 'Staging directory', fr: 'Dossier de dépôt' },
  'admin.system.config.music_dir': { en: 'Music directory', fr: 'Dossier musique' },
  'admin.system.config.beets_configured': { en: 'beets configured', fr: 'beets configuré' },
  'admin.system.config.beets_config_configured': {
    en: 'beets config file configured',
    fr: 'Fichier de config beets renseigné',
  },
  'admin.system.config.import_max_file_mb': {
    en: 'Max import size (MB)',
    fr: 'Taille max d’import (Mo)',
  },
  'admin.tab.imports': { en: 'Import', fr: 'Import' },
  'admin.imports.uploadTitle': { en: 'Send audio to the library', fr: 'Envoyer de l’audio dans la bibliothèque' },
  'admin.imports.description': {
    en: 'Uploads and files dropped in the watch folder are verified, tagged with beets when configured, then moved into MUSIC_DIR (or imported by beets) and scanned by Navidrome.',
    fr: 'Les fichiers envoyés ou déposés dans le dossier surveillé sont vérifiés, tagués avec beets s’il est configuré, puis déplacés dans MUSIC_DIR (ou importés par beets) et scannés par Navidrome.',
  },
  'admin.imports.upload': { en: 'Upload audio files', fr: 'Envoyer des fichiers audio' },
  'admin.imports.uploading': { en: 'Uploading {name}…', fr: 'Envoi de {name}…' },
  'admin.imports.dropTitle': { en: 'Drop audio files here', fr: 'Déposez des fichiers audio ici' },
  'admin.imports.dropHint': {
    en: 'FLAC, MP3, M4A, OGG, Opus, WAV, AIFF, AAC, WMA or MKA · up to {size} MB per file.',
    fr: 'FLAC, MP3, M4A, OGG, Opus, WAV, AIFF, AAC, WMA ou MKA · jusqu’à {size} Mo par fichier.',
  },
  'admin.imports.inbox': { en: 'Watch folder', fr: 'Dossier surveillé' },
  'admin.imports.musicDir': { en: 'Music folder', fr: 'Dossier musique' },
  'admin.imports.beets': { en: 'beets', fr: 'beets' },
  'admin.imports.beetsOn': { en: 'Configured', fr: 'Configuré' },
  'admin.imports.beetsOff': {
    en: 'Not configured — atomic move into MUSIC_DIR',
    fr: 'Non configuré — déplacement atomique dans MUSIC_DIR',
  },
  'admin.imports.beetsConfig': { en: 'Custom config file', fr: 'Fichier de config dédié' },
  'admin.imports.maxSize': { en: 'Max file size', fr: 'Taille max' },
  'admin.imports.maxSizeValue': { en: '{size} MB', fr: '{size} Mo' },
  'admin.imports.musicDirMissing': {
    en: 'MUSIC_DIR is not configured: uploads cannot be moved into the library until it points to the folder shared with Navidrome (or configure beets).',
    fr: 'MUSIC_DIR n’est pas configuré : les fichiers ne peuvent pas rejoindre la bibliothèque tant que ce dossier ne pointe pas vers le dossier partagé avec Navidrome (ou configurez beets).',
  },
  'admin.imports.scan': { en: 'Scan watch folder', fr: 'Scanner le dossier' },
  'admin.imports.scanned': {
    en: '{count} file(s) queued from the watch folder.',
    fr: '{count} fichier(s) mis en file depuis le dossier surveillé.',
  },
  'admin.imports.uploaded': { en: '{name} queued for import.', fr: '{name} mis en file d’import.' },
  'admin.imports.failedUpload': {
    en: 'Upload failed for {name}: {message}',
    fr: 'Échec de l’envoi de {name} : {message}',
  },
  'admin.imports.retried': { en: 'Import queued again.', fr: 'Import relancé.' },
  'admin.imports.jobsTitle': { en: 'Import queue', fr: 'File d’import' },
  'admin.imports.summary': {
    en: 'Queued {queued} · Processing {processing} · Completed {completed} · Failed {failed}',
    fr: 'En attente {queued} · En cours {processing} · Terminés {completed} · Échecs {failed}',
  },
  'admin.imports.loading': { en: 'Loading imports…', fr: 'Chargement des imports…' },
  'admin.imports.emptyTitle': { en: 'No imports yet', fr: 'Aucun import' },
  'admin.imports.emptyDescription': {
    en: 'Upload an audio file or drop files into the watch folder to import them.',
    fr: 'Envoyez un fichier audio ou déposez des fichiers dans le dossier surveillé pour les importer.',
  },
  'admin.imports.state.queued': { en: 'Queued', fr: 'En attente' },
  'admin.imports.state.processing': { en: 'Processing', fr: 'En cours' },
  'admin.imports.state.completed': { en: 'Completed', fr: 'Terminé' },
  'admin.imports.state.failed': { en: 'Failed', fr: 'Échec' },
  'admin.imports.kind.watch': { en: 'watch folder', fr: 'dossier surveillé' },
  'admin.imports.kind.upload': { en: 'upload', fr: 'envoi' },
  'admin.imports.dest': { en: 'Moved to {path}', fr: 'Déplacé vers {path}' },
  'admin.imports.retry': { en: 'Retry import', fr: 'Relancer l’import' },
  'admin.imports.delete': { en: 'Delete import record', fr: 'Supprimer l’entrée d’import' },
  'admin.imports.deleteConfirm': {
    en: 'Remove this import record?',
    fr: 'Supprimer cette entrée d’import ?',
  },
  'offline.offline': { en: 'Offline — showing cached data', fr: 'Hors ligne — données en cache' },
  'offline.online': { en: 'Online', fr: 'En ligne' },
  'offline.onlinePending': { en: 'Back online', fr: 'De retour en ligne' },
  'offline.pending.one': {
    en: '{count} change waiting to sync',
    fr: '{count} modification en attente de synchronisation',
  },
  'offline.pending.other': {
    en: '{count} changes waiting to sync',
    fr: '{count} modifications en attente de synchronisation',
  },
  'offline.syncing': { en: 'Syncing pending changes…', fr: 'Synchronisation des modifications…' },
  'offline.syncNow': { en: 'Sync now', fr: 'Synchroniser' },
  'downloads.tab': { en: 'Downloads', fr: 'Téléchargements' },
  'downloads.heading': { en: 'Offline downloads', fr: 'Téléchargements hors ligne' },
  'downloads.description': {
    en: 'Downloaded tracks are stored on this device for this account and play through the local audio engine even without a network connection.',
    fr: 'Les morceaux téléchargés sont stockés sur cet appareil pour ce compte et sont lus par le moteur audio local même sans réseau.',
  },
  'downloads.loading': { en: 'Loading downloads…', fr: 'Chargement des téléchargements…' },
  'downloads.storage': { en: '{count} track(s) · {size}', fr: '{count} morceau(x) · {size}' },
  'downloads.inProgress': { en: '{count} downloading', fr: '{count} en cours' },
  'downloads.play': { en: 'Play downloads', fr: 'Lire les téléchargements' },
  'downloads.error': { en: 'Download failed: {message}', fr: 'Échec du téléchargement : {message}' },
  'downloads.emptyTitle': { en: 'No downloads yet', fr: 'Aucun téléchargement' },
  'downloads.emptyDescription': {
    en: 'Use the download button on a track to keep it available offline.',
    fr: 'Utilisez le bouton de téléchargement sur un morceau pour le garder disponible hors ligne.',
  },
  'downloads.download': { en: 'Download for offline', fr: 'Télécharger hors ligne' },
  'downloads.downloading': { en: 'Downloading…', fr: 'Téléchargement…' },
  'downloads.downloaded': { en: 'Downloaded — remove', fr: 'Téléchargé — retirer' },
  'downloads.open': { en: 'Manage downloads', fr: 'Gérer les téléchargements' },

  // Car mode / 2DIN faceplate
  'pioneer.forward': { en: 'Forward', fr: 'Suivant' },
  'pioneer.searchPlaceholder': { en: 'What do you want to play?', fr: 'Que voulez-vous écouter ?' },
  'pioneer.yourLibrary': { en: 'Your Library', fr: 'Bibliothèque' },
  'pioneer.create': { en: 'Create', fr: 'Créer' },
  'pioneer.recents': { en: 'Recents', fr: 'Récents' },
  'pioneer.byName': { en: 'A–Z', fr: 'A–Z' },
  'pioneer.filterLibrary': { en: 'Filter your library', fr: 'Filtrer la bibliothèque' },
  'pioneer.likedSongs': { en: 'Liked Songs', fr: 'Titres likés' },
  'pioneer.artist': { en: 'Artist', fr: 'Artiste' },
  'pioneer.nowPlaying': { en: 'Now playing', fr: 'En cours de lecture' },
  'pioneer.aboutArtist': { en: 'About the artist', fr: 'À propos de l’artiste' },
  'pioneer.nextInQueue': { en: 'Next in queue', fr: 'À suivre' },
  'pioneer.openQueue': { en: 'Open queue', fr: 'Ouvrir la file' },
  'pioneer.goToAlbum': { en: 'Go to album', fr: 'Voir l’album' },
  'pioneer.goToArtist': { en: 'Go to artist', fr: 'Voir l’artiste' },
  'pioneer.madeFor': { en: 'Made for', fr: 'Fait pour' },
  'pioneer.mixes': { en: 'Mixes', fr: 'Mixes' },
  'pioneer.columnTitle': { en: 'Title', fr: 'Titre' },
  'pioneer.columnPlays': { en: 'Plays', fr: 'Écoutes' },
  'pioneer.columnActions': { en: 'Actions', fr: 'Actions' },
  'pioneer.columnDuration': { en: 'Duration', fr: 'Durée' },
  'pioneer.trackCount.one': { en: '{count} song', fr: '{count} titre' },
  'pioneer.trackCount.other': { en: '{count} songs', fr: '{count} titres' },
  'pioneer.albumCount.one': { en: '{count} album', fr: '{count} album' },
  'pioneer.albumCount.other': { en: '{count} albums', fr: '{count} albums' },
  'car.loading': { en: 'Loading car mode…', fr: 'Chargement du mode voiture…' },
  'car.exit': { en: 'Exit car mode', fr: 'Quitter le mode voiture' },
  'car.modeLabel': { en: 'Car mode', fr: 'Mode voiture' },
  'car.hint': {
    en: 'Touch controls · PULSE uses Web Audio · clips load on demand and are cached in IndexedDB',
    fr: 'Commandes tactiles · PULSE utilise Web Audio · les clips sont chargés à la demande et mis en cache dans IndexedDB',
  },
  'car.attHint': {
    en: 'ATT: instant mute / restore',
    fr: 'ATT : coupure / rétablissement instantané',
  },
  'car.dimHint': { en: 'DIM: dim the display', fr: 'DIM : baisser la luminosité' },
  'car.pulseHint': {
    en: 'PULSE: live spectrum bars from Web Audio',
    fr: 'PULSE : barres de spectre en direct via Web Audio',
  },
  'car.clipHint': { en: 'OEL: next clip', fr: 'OEL : clip suivant' },
  'car.modeHint': {
    en: 'FULL / ECO performance mode',
    fr: 'Mode de performance FULL / ECO',
  },

  // Formatting
  'format.relative.justNow': { en: 'just now', fr: 'à l’instant' },
  'format.relative.minutes': { en: '{count} min ago', fr: 'il y a {count} min' },
  'format.relative.hours': { en: '{count} h ago', fr: 'il y a {count} h' },
  'format.relative.days': { en: '{count} d ago', fr: 'il y a {count} j' },
} as const;

export type MessageKey = keyof typeof messages;
export type TranslationVars = Record<string, string | number>;

export function translate(
  language: Language,
  key: MessageKey,
  vars?: TranslationVars,
): string {
  const template = messages[key][language];
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    vars[name] !== undefined ? String(vars[name]) : match,
  );
}

interface I18nContextValue {
  language: Language;
  locale: string;
  setLanguage: (language: Language) => void;
  t: (key: MessageKey, vars?: TranslationVars) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(() => {
    const initial = readStoredLanguage();
    activeLanguage = initial;
    return initial;
  });

  const setLanguage = useCallback((next: Language) => {
    activeLanguage = next;
    setLanguageState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage unavailable: the language still applies to this session.
    }
  }, []);

  useEffect(() => {
    activeLanguage = language;
    document.documentElement.lang = language;
  }, [language]);

  const t = useCallback(
    (key: MessageKey, vars?: TranslationVars) => translate(language, key, vars),
    [language],
  );

  const value = useMemo<I18nContextValue>(
    () => ({ language, locale: localeFor(language), setLanguage, t }),
    [language, setLanguage, t],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const context = useContext(I18nContext);
  if (!context) {
    throw new Error('useI18n must be used within I18nProvider');
  }
  return context;
}
