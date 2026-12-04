# Thème 09 : Obsidian Okabe Dark (Mode Sombre Neutre CVD-Safe)

## 1. Origine & Fondements Scientifiques
Conçu en croisant la palette universelle **Okabe-Ito CUD** (Okabe & Ito, 2008) avec les principes d'ergonomie du mode sombre anti-halation (Piepenbrock et al., 2013 ; Sheedy et al., 2005). Contrairement à `07-nord-cognitive-dark` (teinté bleu arctique), **Obsidian Okabe Dark** repose sur une base ardoise neutre (`#161B22`) qui s'harmonise avec toute charte graphique sombre tout en doublant la séparation perceptuelle catégorielle et en garantissant un contraste WCAG AA/AAA sur chaque encodage.

### Principes Psychophysiques :
- **Fond Ardoise Neutre Anti-Halation (`#161B22`)** : Évite l'irradiation du noir pur (`#000000`) tout en offrant un contraste de **15.65:1 (WCAG AAA)** avec le texte principal `#F0F4F8`.
- **Séparation Perceptuelle & Daltonisme (CVD-Safe)** : Les 8 couleurs de la palette catégorielle sont calibrées simultanément sur l'axe Bleu–Jaune ($b^*$) et sur la luminance ($L^*$), assurant une discrimination nette en vision trichromate (Min $\Delta E_{00} = 15.9$, moyenne $41.2$) ainsi qu'en deutéranopie (top-5 Min $\Delta E_{00} = 11.0$) et protanopie (top-5 Min $\Delta E_{00} = 15.0$) selon les matrices de Machado et al. (2009).
- **Rampe Séquentielle Strictement Monotone en $L^*$** : Progression régulière de $L^* = 24.1$ (`#1E3A5F`) à $L^* = 92.1$ (`#D4ECFB`) avec un pas minimal $\Delta E_{00} = 10.1$.

---

## 2. Caractéristiques Chromatiques & Typographiques

### 2.1 Système de Couleurs
- **Surfaces (Ardoise Neutre)** :
  - `--chart-bg` (`#161B22` — Fond sombre neutre).
  - `--chart-surface` (`#1F2630` — Surface de conteneur).
  - `--chart-surface-raised` (`#26303D` — Surface surélevée / infobulle).
  - `--chart-border` (`#303B4A`) et `--chart-border-strong` (`#475569`).
- **Textes** :
  - `--chart-text-primary` (`#F0F4F8` — **15.65:1**, WCAG AAA).
  - `--chart-text-secondary` (`#CBD5E1` — **11.65:1**, WCAG AAA).
  - `--chart-text-muted` (`#8B98A9` — **5.90:1**, WCAG AA).
- **Palette Catégorielle (8 couleurs, toutes $\ge 5.39:1$ sur `#161B22`)** :
  - `--chart-color-1` (`#56B4E9` — Bleu ciel focal, 7.50:1).
  - `--chart-color-2` (`#F59E0B` — Ambre Okabe, 8.05:1).
  - `--chart-color-3` (`#34D399` — Émeraude sarcelle, 9.00:1).
  - `--chart-color-4` (`#EE6B4D` — Vermillon corail, 5.64:1).
  - `--chart-color-5` (`#F5E663` — Jaune sable lumineux, 13.49:1).
  - `--chart-color-6` (`#DF7EB8` — Orchidée magenta, 6.44:1).
  - `--chart-color-7` (`#638BF5` — Bleu cobalt, 5.39:1).
  - `--chart-color-8` (`#BCC8D6` — Ardoise argent neutre, 10.19:1).
- **Sémantique** :
  - `positive` (`#34D399`, 9.00:1), `negative` (`#F87171`, 6.25:1), `warning` (`#FBBF24`, 10.36:1), `info` (`#60A5FA`, 6.80:1), `neutral` (`#94A3B8`, 6.75:1).

### 2.2 Système Typographique
- **Police Principale** : `Inter` — haute hauteur d'x et netteté optimale sur fond sombre.
- **Police Numérique / Monospace** : `JetBrains Mono` — chiffres tabulaires et glyphes sans ambiguïté.

---

## 3. Cas d'Usage Recommandés
- **Diaporamas sombres en lecture calme sur écran** (style `observatoire`) et revues produit / data / engineering.
- **Dashboards sombres d'entreprise** nécessitant un fond neutre compatible avec toute identité de marque.
- **Comparaisons multicatégorielles en mode sombre** exigeant une accessibilité daltonisme stricte.

---

## 4. Analyse d'Accessibilité (WCAG 2.2 & CIEDE2000)
- **Texte principal** : `#F0F4F8` sur `#161B22` $\rightarrow$ **15.65:1** (**WCAG AAA**).
- **Sémantique minimale** : `#F87171` (`negative`) $\rightarrow$ **6.25:1** (**WCAG AA+**).
- **Palette catégorielle minimale** : `#638BF5` $\rightarrow$ **5.39:1** (**WCAG AA** sur toutes les séries).
- **Audit CIEDE2000** (`node test/verify-palette-uniformity.js`) :
  - Normal (8 couleurs) : Min $\Delta E_{00} = 15.9$, Moyenne $= 41.2$.
  - Deutéranopie (top-5) : Min $\Delta E_{00} = 11.0$.
  - Protanopie (top-5) : Min $\Delta E_{00} = 15.0$.
  - Séquentielle : Monotone strict en $L^*$ ($24.1 \rightarrow 92.1$), Min $\Delta E_{00} = 10.1$, Moyenne $= 12.0$.

---

## 5. Références Académiques
- **Okabe, M., & Ito, K. (2008)**. *Color Universal Design (CUD) — How to make figures and presentations that are friendly to colorblind people*.
- **Machado, G. M., Oliveira, M. M., & Fernandes, L. A. F. (2009)**. *A Physiologically-based Model for Simulation of Color Vision Deficiency*. IEEE TVCG, 15(6), 1291–1298.
- **Piepenbrock, C., Mayr, S., Mund, I., & Buchner, A. (2013)**. *Positive display polarity is advantageous for both younger and older adults*. Ergonomics, 56(7), 1116–1124.
