# Thème 10 : Editorial Warm Paper (Papier Chaud Anti-Éblouissement)

## 1. Origine & Fondements Scientifiques
Inspiré par la tradition de la presse économique et analytique (*Financial Times*, *The Economist*) et fondé sur les travaux d'**Arnold Wilkins** (2003, *Visual Stress*) sur la réduction de la luminance de fond et du stress visuel en lecture prolongée. Là où `06-tufte-minimalist-executive` privilégie une monochromie grise à accent unique, **Editorial Warm Paper** associe un fond papier chaud anti-éblouissement (`#FAF7F2`) à une palette catégorielle complète de 8 couleurs éditoriales rigoureusement auditée en CIEDE2000 et daltonisme (CVD).

### Principes Psychophysiques :
- **Papier Chaud Anti-Éblouissement (`#FAF7F2`)** : Diminue l'éblouissement des écrans haute luminosité par rapport au `#FFFFFF` pur, tout en maintenant un contraste **16.37:1 (WCAG AAA)** avec l'encre charbon `#1C1917`.
- **Palette Catégorielle Riche & CVD-Safe** : Teintes minérales et éditoriales (pétrole, vermillon, sarcelle, ocre, prune, ardoise ciel, terre de Sienne, gris chaud) étagées en luminance et teinte pour rester discernables en deutéranopie (top-5 Min $\Delta E_{00} = 10.9$), protanopie ($13.9$) et tritanopie ($12.8$).
- **Rampe Séquentielle Terre Monotone en $L^*$** : Dégradé continu de $L^* = 93.3$ (`#F2EBE1`) à $L^* = 15.8$ (`#33241D`), idéal pour les cartes choroplèthes et matrices de chaleur imprimables.

---

## 2. Caractéristiques Chromatiques & Typographiques

### 2.1 Système de Couleurs
- **Surfaces (Papier Chaud)** :
  - `--chart-bg` (`#FAF7F2` — Fond papier éditorial).
  - `--chart-surface` (`#F3EEE6` — Surface secondaire).
  - `--chart-surface-raised` (`#FFFFFF` — Surface surélevée).
  - `--chart-border` (`#E5DDD2`) et `--chart-border-strong` (`#CFC4B4`).
- **Textes** :
  - `--chart-text-primary` (`#1C1917` — **16.37:1**, WCAG AAA).
  - `--chart-text-secondary` (`#44403C` — **9.61:1**, WCAG AAA).
  - `--chart-text-muted` (`#6B6560` — **5.38:1**, WCAG AA).
- **Palette Catégorielle (8 couleurs, toutes $\ge 3.74:1$ sur `#FAF7F2`)** :
  - `--chart-color-1` (`#0F5499` — Bleu pétrole, 7.15:1).
  - `--chart-color-2` (`#B52B22` — Vermillon éditorial, 5.90:1).
  - `--chart-color-3` (`#16806B` — Sarcelle profonde, 4.53:1).
  - `--chart-color-4` (`#A67700` — Ocre doré, 3.74:1).
  - `--chart-color-5` (`#632258` — Prune foncé, 10.34:1).
  - `--chart-color-6` (`#4182B0` — Ardoise ciel, 3.90:1).
  - `--chart-color-7` (`#6E4020` — Terre de Sienne, 8.13:1).
  - `--chart-color-8` (`#736C65` — Gris chaud neutre, 4.84:1).
- **Sémantique** :
  - `positive` (`#1B6E4B`, 5.82:1), `negative` (`#B83227`, 5.58:1), `warning` (`#A15C07`, 4.85:1), `info` (`#0F5499`, 7.15:1), `neutral` (`#6B6560`, 5.38:1).

### 2.2 Système Typographique
- **Police Principale** : `IBM Plex Sans` — précision éditoriale et lisibilité prolongée.
- **Police Numérique / Monospace** : `IBM Plex Mono` — alignement tabulaire rigoureux des chiffres et tableaux financiers.

---

## 3. Cas d'Usage Recommandés
- **Rapports économiques, études sectorielles, publications et synthèses PDF/impression** (en particulier avec les styles `editorial` et `suisse`).
- **Tableaux de bord analytiques consultés longuement** où le blanc pur fatigue la vision.
- **Séries multicatégorielles (jusqu'à 8 catégories)** nécessitant élégance éditoriale et sûreté daltonisme.

---

## 4. Analyse d'Accessibilité (WCAG 2.2 & CIEDE2000)
- **Texte principal** : `#1C1917` sur `#FAF7F2` $\rightarrow$ **16.37:1** (**WCAG AAA**).
- **Sémantique minimale** : `#A15C07` (`warning`) $\rightarrow$ **4.85:1** (**WCAG AA** sur tous les statuts).
- **Palette catégorielle minimale** : `#A67700` $\rightarrow$ **3.74:1** (supérieur au seuil graphique WCAG 3:1 et à notre plancher 3.5:1).
- **Audit CIEDE2000** (`node test/verify-palette-uniformity.js`) :
  - Normal (8 couleurs) : Min $\Delta E_{00} = 16.7$, Moyenne $= 34.8$.
  - Deutéranopie (top-5) : Min $\Delta E_{00} = 10.9$.
  - Protanopie (top-5) : Min $\Delta E_{00} = 13.9$.
  - Tritanopie (top-5) : Min $\Delta E_{00} = 12.8$.
  - Séquentielle : Monotone strict en $L^*$ ($93.3 \rightarrow 15.8$), Min $\Delta E_{00} = 6.9$, Moyenne $= 12.8$.

---

## 5. Références Académiques
- **Wilkins, A. J. (2003)**. *Reading Through Colour: How Coloured Filters Can Reduce Reading Difficulty, Eye Strain, and Headaches*. Wiley.
- **Sharma, G., Wu, W., & Dalal, E. N. (2005)**. *The CIEDE2000 Color-Difference Formula: Implementation Notes, Supplementary Test Data, and Mathematical Observations*. Color Research & Application, 30(1), 21–30.
- **Machado, G. M., Oliveira, M. M., & Fernandes, L. A. F. (2009)**. *A Physiologically-based Model for Simulation of Color Vision Deficiency*. IEEE TVCG, 15(6), 1291–1298.
