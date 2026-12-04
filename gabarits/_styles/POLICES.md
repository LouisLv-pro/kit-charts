# Polices des styles de diaporama

Chaque style embarque ses polices par défaut. Elles sont intégrées à la page du diaporama :
aucune requête réseau à l'ouverture. La police d'une marque (`marque.json`) passe devant.

Toutes sont sous licence SIL Open Font License 1.1 (OFL) : usage, intégration et redistribution
libres, y compris dans un document commercial. Texte de la licence : <https://openfontlicense.org>.

| Style          | Famille                    | Rôle            | Fichiers (`<style>/polices/`)                        | Auteurs                                                                                               |
| -------------- | -------------------------- | --------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| editorial      | Newsreader                 | titres          | `newsreader-latin-wght-normal.woff2`                 | Copyright 2020 The Newsreader Project Authors (github.com/productiontype/Newsreader)                  |
| editorial      | IBM Plex Sans              | texte, chiffres | `ibm-plex-sans-latin-wght-normal.woff2`              | Copyright 2019 IBM Corp.                                                                              |
| institutionnel | Hanken Grotesk             | titres, texte   | `hanken-grotesk-latin-wght-normal.woff2`             | Copyright 2021 The Hanken Grotesk Project Authors (github.com/marcologous/hanken-grotesk)             |
| projection     | Barlow Semi Condensed      | titres          | `barlow-semi-condensed-latin-{600,700}-normal.woff2` | Copyright 2017 The Barlow Project Authors (github.com/jpt/barlow)                                     |
| projection     | Barlow                     | texte, chiffres | `barlow-latin-{400,500,600}-normal.woff2`            | Copyright 2017 The Barlow Project Authors (github.com/jpt/barlow)                                     |
| suisse         | Instrument Sans            | titres          | `instrument-sans-latin-wght-normal.woff2`            | Copyright 2022 The Instrument Sans Project Authors (github.com/Instrument/instrument-sans)            |
| suisse         | IBM Plex Sans              | texte, chiffres | `ibm-plex-sans-latin-wght-normal.woff2`              | Copyright 2019 IBM Corp.                                                                              |
| lisible        | Atkinson Hyperlegible Next | titres, texte   | `atkinson-hyperlegible-next-latin-wght-normal.woff2` | Copyright 2024 Braille Institute of America, Inc. (github.com/googlefonts/atkinson-hyperlegible-next) |
| observatoire   | Space Grotesk              | titres          | `space-grotesk-latin-wght-normal.woff2`              | Copyright 2018 The Space Grotesk Project Authors (github.com/floriankarsten/space-grotesk)            |
| observatoire   | Inter                      | texte, chiffres | `inter-latin-wght-normal.woff2`                      | Copyright 2020 The Inter Project Authors (github.com/rsms/inter)                                      |

Source des fichiers : paquets `@fontsource` et `@fontsource-variable` 5.3.0, sous-ensemble latin
(accents français compris), format WOFF2. Un style pèse 300 ko de polices au plus.

Ajouter une police : la déposer dans `<style>/polices/`, la citer dans `fonts.files` du
`style.json`, puis ajouter sa ligne ici avec sa licence.
