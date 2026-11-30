# React + TypeScript + Vite

## Utilisation

Le planning s'adapte aux téléphones et tablettes ; les tableaux larges défilent horizontalement. Dans « Semaine précise », utilisez « Gérer » dans la case d'une personne pour modifier les créneaux, pauses et incidents, ajouter un congé ou un retard, ou marquer un repos pour cette date. Le repos suspend les créneaux et l'école ce jour-là sans les supprimer et ne supprime pas les incidents. Les changements de créneau concernent la date choisie ; modifier ou supprimer un incident portant sur plusieurs jours affecte toute sa période.
Un bouton « + Repos » permet aussi de marquer directement le jour de repos dans la case ; « Retirer repos » rétablit les créneaux précédemment enregistrés. En présence d'incidents, une confirmation est demandée avant d'ajouter le repos.

L'estimation salariale utilise une base de 2 100 € nets mensuels pour un contrat de 40 heures couvrant tout le mois. Choisissez la personne et le mois : l'écart est calculé à partir de la fiche mensuelle, des plannings et des incidents enregistrés. Pour un mois en cours ou à venir, il inclut les jours encore planifiés. Cette estimation ne tient pas compte des majorations ni des règles de paie et doit être vérifiée par la comptable.
Le remboursement Navigo peut être ajouté séparément : le prix initial est de 90,80 € et la part employeur de 50 %, selon les informations communiquées. La case reprend initialement le Pass Navigo de la personne dans « Équipe » ; le choix et les montants sont modifiables pour l'estimation en cours et ne sont pas enregistrés.

Pour un mois complet, la fiche utilise la référence demandée de 173,34 heures décimales pour 40 heures hebdomadaires ; les autres contrats sont calculés proportionnellement et arrondis à deux décimales. Un mois de début ou de fin de contrat est estimé au prorata des jours ouvrés (lundi à vendredi). Le contrat mensuel et l'écart, comme les autres durées, sont affichés en heures et minutes ; les exports CSV pour la comptable restent en heures décimales. Le calcul du mois incomplet est indicatif et doit être confirmé par la comptable.

Dans « Retards », les boutons du détail du mois permettent de modifier ou de supprimer chaque enregistrement. Les autres incidents peuvent être corrigés dans « Incidents et jours fériés ».
Pour un congé sans solde, choisissez « Journée complète » ou « Quelques heures » ; dans le second cas, indiquez la durée non travaillée par jour. Conservez le créneau prévu : le calcul déduit automatiquement ces heures des heures réalisées, sans les ajouter aux heures rémunérées, dans la limite des heures prévues. S'il n'y a pas d'horaire prévu, aucune durée n'est déduite. La fiche et l'estimation salariale en tiennent compte ; cette dernière reste indicative.
Pour une absence, choisissez également une journée complète ou indiquez les heures non travaillées par jour. La durée est déduite dans la limite des heures prévues, sans supprimer le créneau.
Pour une absence partielle, les heures de début et de fin sont facultatives et s'appliquent à chaque jour sélectionné. Le planning affiche les plages restantes sans modifier le créneau d'origine. Le calcul déduit le chevauchement avec les horaires prévus, en excluant la pause de 13h à 14h lorsque le créneau prévoit une pause de 60 minutes couvrant cet intervalle. Si une pause différente est prévue, si une pause de 60 minutes ne couvre pas 13h–14h, ou pour l'école, vérifiez et indiquez manuellement la durée non travaillée. Sans heures de début et de fin, la durée saisie reste utilisée. Les absences déjà enregistrées avec horaires sont aussi recalculées.
Dans le planning d'une semaine précise, les heures hebdomadaires du contrat et les heures réalisées sont affichées séparément. Le total des heures réalisées tient compte des congés sans solde et des autres incidents ; il comprend les jours futurs encore prévus.
Une journée d'école compte 7 heures de travail avant les éventuelles absences, même si les horaires saisis sont différents. Elle entre dans les heures du contrat ; seules les heures dépassant le contrat constituent un écart positif.
Les heures comptabilisées ajoutent aux heures réalisées les congés payés et les heures prévues les jours fériés. La couleur et l'écart les comparent au contrat ; ils ne constituent pas une fiche de paie.
La date est obligatoire pour les heures en plus ou en moins ; elle est proposée automatiquement lorsque l'incident est ajouté depuis la case d'un jour. La fiche mensuelle affiche la date et la durée de chaque événement enregistré.

Dans « Fiche mensuelle », chaque fiche dispose de ses propres boutons CSV et impression/PDF : ils ne contiennent que la personne choisie, sans le suivi général. Le CSV individuel comprend le récapitulatif et le détail quotidien de cette personne. Le CSV général et son suivi restent disponibles séparément. Les données de contrat proviennent de la fiche de la personne dans « Équipe ».
La fonction de chaque assistante (dentaire, référente ou en alternance) se modifie dans « Équipe » et figure sous son nom dans la fiche mensuelle et dans les CSV.
Dans « Équipe », les colonnes d'absences et d'arrêts maladie affichent les jours et heures décomptés pour l'année en cours, selon les horaires prévus et les incidents enregistrés.
Dans le premier récapitulatif mensuel, les dates figurent sous les totaux de chaque type d'événement ; elles apparaissent aussi dans des colonnes distinctes du CSV. Les dates correspondent aux événements enregistrés, même si aucune heure n'est décomptée.
L'écart mensuel est accompagné des écarts de chaque semaine, limitée aux jours du mois affiché : la fiche d'un mois ne contient aucun jour d'un autre mois, et le contrat de la semaine partielle est calculé au prorata de ses jours ouvrés. Les semaines incluent les congés payés et jours fériés et les jours futurs restent prévisionnels. Leur somme ne correspond pas nécessairement à l'écart mensuel, fondé sur la référence mensuelle du contrat.

## Base de données Supabase

Les données de l'application sont enregistrées dans Supabase : l'affichage est chargé depuis la base au démarrage et chaque modification y est enregistrée automatiquement (indicateur « Enregistré » en haut de page). Rien n'est enregistré dans le navigateur ; si le chargement échoue, l'application n'affiche pas de données vides et aucune écriture n'a lieu.

Configuration :
1. Dans `.env` : `VITE_SUPABASE_URL` (Connect → Project URL) et `VITE_SUPABASE_PUBLISHABLE_KEY` (Settings → API Keys → Publishable key). Ne jamais y mettre la clé secrète. Redémarrer le serveur après toute modification de `.env`.
2. Exécuter `supabase/schema.sql` pour une base neuve, puis `supabase/setup-access.sql` (ordre d'affichage, droits d'accès et règles RLS réservées au compte autorisé).
3. Créer le compte dans Authentication → Users (« Add user », e-mail autorisé et mot de passe) et désactiver les inscriptions publiques (Authentication → Sign In / Providers → « Allow new users to sign up »).

Sans connexion, aucune donnée n'est lisible. Les sauvegardes Excel et JSON de « Données » restent utiles ; leur restauration remplace le contenu de la base. Les données enregistrées avant la migration dans le navigateur ne sont plus utilisées, mais elles n'ont pas été supprimées. Le plan gratuit de Supabase ne propose pas de sauvegardes automatiques téléchargeables : exportez régulièrement une sauvegarde Excel.

Les données sont partagées entre appareils après connexion, mais l'affichage n'est rechargé qu'à l'ouverture de la page : rechargez-la pour voir les modifications faites ailleurs. Deux personnes modifiant en même temps la même ligne : la dernière écriture l'emporte.

Dans « Planning », « Exporter la sauvegarde Excel » télécharge un fichier `.xlsx` contenant les plannings consultables et une copie complète des données (équipe, contrats, incidents et paramètres compris). « Restaurer la sauvegarde Excel » vérifie le fichier, puis demande confirmation avant de remplacer toutes les données actuelles. La restauration utilise la copie interne au moment de l'export : les modifications apportées aux feuilles visibles dans Excel ne sont pas importées. Le fichier contient des données personnelles ; conservez-en régulièrement une copie dans un endroit sécurisé. Les sauvegardes JSON existantes restent disponibles dans « Données ».

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type-aware lint rules:

```js
export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...

      // Remove tseslint.configs.recommended and replace with this
      tseslint.configs.recommendedTypeChecked,
      // Alternatively, use this for stricter rules
      tseslint.configs.strictTypeChecked,
      // Optionally, add this for stylistic rules
      tseslint.configs.stylisticTypeChecked,

      // Other configs...
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])

```

You can also install [eslint-plugin-react-x](https://npmx.dev/package/eslint-plugin-react-x) and [eslint-plugin-react-dom](https://npmx.dev/package/eslint-plugin-react-dom) for React-specific lint rules:

```js
// eslint.config.js
import reactX from 'eslint-plugin-react-x'
import reactDom from 'eslint-plugin-react-dom'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...
      // Enable lint rules for React
      reactX.configs['recommended-typescript'],
      // Enable lint rules for React DOM
      reactDom.configs.recommended,
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])

```
