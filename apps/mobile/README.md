# 7MI Android

App Android Expo au style Pioneer, reliée à un serveur 7MI Core.

<p>
  <img src="docs/player.webp" width="190" alt="Lecteur">
  <img src="docs/home.webp" width="190" alt="Accueil">
  <img src="docs/lyrics.webp" width="190" alt="Paroles">
  <img src="docs/settings.webp" width="190" alt="Réglages">
</p>

- Lecteur en façade d'autoradio : la molette règle le volume, un appui lance ou arrête la lecture.
- Accueil, recherche, bibliothèque, file d'attente, paroles, favoris et demandes de musique.
- Lecture écran éteint, avec les commandes dans la notification et sur l'écran verrouillé.
- Couleur et image de l'écran partagées avec le thème Pioneer du site. Français et anglais.

## Essayer sur un téléphone

Il faut un serveur 7MI Core de la même version que l'app, joignable depuis le téléphone.

```bash
pnpm install
pnpm --filter @7mi/mobile dev
```

Installez Expo Go, puis scannez le QR code. Le téléphone et l'ordinateur doivent être sur le même réseau.
Depuis WSL, ajoutez `--tunnel`. La lecture écran éteint se teste avec l'APK, pas avec Expo Go.

## Fabriquer un APK

Avec un compte Expo gratuit, sans Android Studio :

```bash
cd apps/mobile
npx eas-cli build --platform android --profile apk
```

Avec Android Studio (JDK et SDK Android installés) :

```bash
cd apps/mobile
npx expo run:android --variant release
```

## Vérifier sans téléphone

```bash
pnpm --filter @7mi/mobile typecheck   # types
pnpm --filter @7mi/mobile build       # paquet Android
npx expo-doctor                       # dépendances natives, depuis apps/mobile
```

`pnpm --filter @7mi/mobile preview` affiche l'interface dans un navigateur. Pour s'y connecter, il faut
un proxy qui sert `/api` sur la même adresse et retire l'en-tête `Origin` : le serveur ne donne pas de
jeton à une page web.

## Bon à savoir

- **Jetons.** La session est gardée dans le coffre sécurisé d'Android. Le lecteur natif n'envoie pas
  d'en-tête : les flux et la pochette de la notification utilisent un ticket limité à l'audio et aux
  pochettes, valable 24 h (`POST /api/auth/media-ticket`).
- **HTTP.** L'app accepte `http://` pour les serveurs à la maison. Sur Internet, utilisez `https://` :
  en HTTP, le mot de passe circule en clair.
- **Images de l'écran.** `assets/oel/` vient des clips `.lkd` de
  [carozerra](https://github.com/youxufkhan/carozerra) (MIT, voir `assets/oel/LICENSE.txt`), convertis en
  PNG transparents pour être teintés.
- **Polices.** VT323, Share Tech Mono et Silkscreen (SIL Open Font License), via `@expo-google-fonts`.
