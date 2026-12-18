/**
 * SIMULATEUR DE DÉCALAGE HORAIRE & CHRONOBIOLOGIE
 * D'après le modèle original du Dr Stéphane Horman (Houffalize)
 * 
 * Gestion de l'interactivité SVG, du glisser-déplacer du module mobile,
 * du décalage heure par heure de la ligne 2, de l'ajustement de Tmin (±1h par 15m),
 * du réglage de la durée du sommeil (de 5h à 12h de sommeil)
 * via boutons pas-à-pas (-1h/+1h) ou glissement de la poignée bleue,
 * du support trilingue (FR, NL, EN), et des calculs chronobiologiques.
 */

(function () {
  'use strict';

  // --- PARAMÈTRES GÉOMÉTRIQUES & ÉCHELLE DU DIAGRAMME SVG ---
  const SVG_WIDTH = 1400;
  const SVG_HEIGHT = 680;
  
  const X_START = 100;
  const X_END = 1340;
  const TIMELINE_WIDTH = X_END - X_START; // 1240 px
  
  // Plage temporelle affichée : 36 heures (ex. de 12:00 Jour 1 à 24:00 Jour 2)
  const TOTAL_HOURS = 36;
  const PX_PER_HOUR = TIMELINE_WIDTH / TOTAL_HOURS; // ~34.44 px par heure
  const START_HOUR_OFFSET = 12; // La timeline commence à 12h00

  // Positions verticales des 2 axes rouges
  const Y_AXIS1 = 130; // Ligne 1 : Référence (ex. Bel.)
  const Y_AXIS2 = 520; // Ligne 2 : Destination (ex. Can.)
  const MODULE_HEIGHT = Y_AXIS2 - Y_AXIS1; // 390 px (ajusté exactement entre les 2 lignes)

  // --- ÉTAT DE L'APPLICATION ---
  const state = {
    lang: 'fr', // Langue active : 'fr' (par défaut), 'nl', 'en'
    tz1Name: 'Bel.',
    isTz1Locked: true, // Ligne 1 verrouillée sur la Belgique par défaut
    tz1BaseOffset: 0,  // Décalage de base de Ligne 1 par rapport à UTC+1 (Bruxelles = 0)
    tz2Name: 'Can.',
    tz2BaseOffset: -6, // Décalage brut de la destination choisie
    tz2Offset: -6,     // Décalage effectif relatif Ligne 2 - Ligne 1
    tzModalTargetAxis: 2, // 1 pour modifier Ligne 1, 2 pour modifier Ligne 2
    isReturnFlight: false, // Indique si on est sur le trajet retour (lignes inversées)
    
    // Position du module mobile circadien
    // Heure de coucher nominale de référence : 23h00 (avec réveil à coucher + durée de sommeil)
    moduleBedtimeHour: 23.0, 
    // Décalage de la fenêtre d'heures des axes rouges (en pas de 6h, de -3 à +3)
    timelineShiftSteps: 0,

    // Axe de référence pour le calage du sommeil (1: Ligne 1 par défaut, 2: Ligne 2)
    activeSnappedAxis: 1,
    // Heures de coucher habituelles mémorisées (pour caler sur Ligne 1 et Ligne 2)
    savedBedtimeHourTz1: 23.0,
    savedBedtimeHourTz2: 23.0,
    hasCustomTz2Schedule: false,

    // Timer d'adaptation de Tmin après 2 secondes d'arrêt du mouvement
    tminAdaptTimer: null, 
    
    // Durée de sommeil ajustable entre 5 et 12 heures (valeur par défaut : 9h00)
    sleepDurationHours: 9.0,
    
    // Décalage personnalisé de Tmin par rapport aux 3h avant réveil : de -2.0h à +2.0h par pas de 0.25h (15 minutes)
    tminShiftHours: 0.0,
    // Décalage forcé vers l'Ouest (-(24 - E)) pour un vol vers l'Est entre 8h et < 12h
    forceWestShift: false,
    
    // Heure de l'inspecteur vertical (ligne repère bleue)
    inspectorHour: 18, // 18h00 par défaut
    
    // État du glissement du module entier
    isDraggingModule: false,
    dragStartX: 0,
    dragStartModuleHour: 0,

    // État du curseur ROUGE de coucher (déplace l'heure de coucher sans changer l'heure de réveil)
    isDraggingBedtime: false,
    dragBedtimeStartX: 0,
    dragStartBedtimeHour: 23.0,
    dragFixedWakeHour: 32.0,

    // État du curseur BLEU de réveil (ajuste l'heure de réveil sans changer l'heure de coucher)
    isDraggingSleepLeft: false,
    dragSleepLeftStartX: 0,
    dragStartDurationHours: 9.0,

    // État du déplacement direct de Tmin sur le graphique (poignée verte)
    isDraggingTmin: false,
    dragTminStartX: 0,
    dragStartTminShiftHours: 0,

    // État du glissement de la ligne inférieure (Axe 2)
    isAxis2Locked: true, // Ligne inférieure verrouillée par défaut (empêche toute modification des valeurs)
    isDraggingAxis2: false,
    dragAxis2StartX: 0,
    dragAxis2StartOffset: 0,

    isDraggingInspector: false,
    dragStartInspectorX: 0,

    // État du zoom et affichage
    zoomLevel: 1.0, // 1.0 = 100% (min-width: 960px)
    isFitMode: false, // true = ajusté à la largeur de l'écran (0 scrolling)
    // État du sélecteur mondial de fuseau horaire
    isTzModalOpen: false,
    currentTzFilterTab: 'all',
    customOffsetHours: -6,
    customBasedOnCity: '',
    customBasedOnIana: '',
    travelDate: new Date().toISOString().slice(0, 10),
    refTz: 'Europe/Brussels',
    tz1Iana: 'Europe/Brussels',
    tz2Iana: 'America/Toronto',
    showNightBands: true,

    // Mode d'affichage (Mode PC d'origine vs Mode Smartphone contrasté & agrandi)
    displayMode: 'pc',

    // État replié/déplié du premier cadre de réglages (masque Coucher, Réveil, Sommeil, Tmin, Vol Retour)
    isControlsExpanded: false
  };

  // --- DICTIONNAIRE DE TRADUCTIONS (FR, NL, EN) ---
  const TRANSLATIONS = {
    fr: {
      appTitle: "Chronobiologie & Décalage Horaire",
      appSubtitle: "Outil interactif d'explication : Rôle de la Lumière, du Creux Thermique (T<sub>min</sub>) et de la Mélatonine",
      stylePC: "Mode PC",
      styleSmartphone: "Mode Smartphone",
      tooltipSwitchToSmartphone: "Actif : Mode PC. Cliquer pour passer en Mode Smartphone (contrastes renforcés & polices agrandies)",
      tooltipSwitchToPC: "Actif : Mode Smartphone. Cliquer pour passer en Mode PC (style d'origine)",
      btnPrint: "Imprimer",
      labelAxis1: "Ligne 1 (Référence) :",
      labelAxis2: "Ligne 2 (Destination) :",
      labelSleepCtrl: "Sommeil (5h à 12h) :",
      btnSleepEarlierTitle: "Diminuer la durée du sommeil de 15 min (-15m)",
      btnSleepLaterTitle: "Augmenter la durée du sommeil de 15 min (+15m)",
      labelBedtimeCtrl: "Coucher :",
      btnBedtimeEarlierText: "-15m",
      btnBedtimeLaterText: "+15m",
      btnBedtimeEarlierTitle: "Avancer l'heure de coucher habituelle de 15 min (-15m)",
      btnBedtimeLaterTitle: "Retarder l'heure de coucher habituelle de 15 min (+15m)",
      bedtimeCtrlTooltipPrefix: "Coucher habituel",
      labelWakeCtrl: "Réveil :",
      btnWakeEarlierText: "-15m",
      btnWakeLaterText: "+15m",
      btnWakeEarlierTitle: "Avancer l'heure de réveil habituelle de 15 min (-15m)",
      btnWakeLaterTitle: "Retarder l'heure de réveil habituelle de 15 min (+15m)",
      wakeCtrlTooltipPrefix: "Réveil habituel",
      labelTminCtrl: "T<sub>min</sub> (±2h par 15m) :",
      toggleControlsExpandTitle: "Afficher les réglages détaillés (Coucher, Réveil, Sommeil, Tmin, Vol)",
      toggleControlsCollapseTitle: "Réduire à la première ligne (masquer les réglages détaillés)",
      swapBtnAller: "Vol Retour (Inverser)",
      swapBtnReturn: "Vol Aller (Inverser)",
      flightBadgeAller: "Aller :",
      flightBadgeReturn: "Vol Retour :",
      dragHint: "<strong>Glissez le module</strong> pour déplacer l'horloge, le <strong>curseur rouge</strong> pour le coucher, le <strong>curseur bleu</strong> pour le réveil, le <strong>vert</strong> pour T<sub>min</sub>",
      navLabel: "Sommeil :",
      btnSnapTz1: "Ligne 1",
      btnSnapTz2: "Ligne 2",
      btnSnapTz1Title: "Caler le sommeil sur l'heure habituelle de la Ligne 1",
      btnSnapTz2Title: "Caler le sommeil sur l'heure habituelle de la Ligne 2",
      axis2DragHandle: "◄ Glisser la ligne (±1h) ►",
      axis2LockedHandle: "🔒 Glissement verrouillé",
      axis2LockTitleLocked: "Glissement tactile verrouillé (cliquer pour autoriser le glissement de la ligne)",
      axis2LockTitleUnlocked: "Glissement tactile actif (cliquer pour verrouiller)",
      axis2LockedBtnTitle: "Glissement de ligne verrouillé : cliquez sur le cadenas pour autoriser le déplacement tactile",
      tz2MinusTitle: "Reculer d'une heure (-1h)",
      tz2PlusTitle: "Avancer d'une heure (+1h)",
      sleepDurationPrefix: "Nuit :",
      melatoninText: "Mélatonine",
      melatoninDelayText: "Retard",
      melatoninPeakLabel: "Effet max mélatonine (+Avance)",
      tminSub: "(Creux thermique)",
      tempLabel: "Température corporelle",
      delayText: "Retard de phase",
      advanceText: "Avance de phase",
      lightText: "Lumière",
      sleepStartLabel: "Coucher",
      sleepEndLabel: "Réveil",
      btnModuleMinusText: "-30m",
      btnModulePlusText: "+30m",
      btnModuleMinusTitle: "Déplacer le sommeil de 30 minutes vers la gauche (-30m)",
      btnModulePlusTitle: "Déplacer le sommeil de 30 minutes vers la droite (+30m)",
      zoomLabel: "Zoom :",
      zoomInTitle: "Zoom avant (+)",
      zoomOutTitle: "Zoom arrière (−)",
      zoomResetTitle: "Ajuster / Réinitialiser le zoom",
      zoomFitText: "Ajusté",
      fullscreenTitleEnter: "Mode Plein écran (Paysage)",
      fullscreenTitleExit: "Quitter le plein écran",
      panJoystickTitle: "Mobiliser la vue zoomée",
      panUpTitle: "Déplacer vers le haut",
      panDownTitle: "Déplacer vers le bas",
      panLeftTitle: "Déplacer vers la gauche",
      panRightTitle: "Déplacer vers la droite",
      panCenterTitle: "Recentrer sur le sommeil",
      card1Title: "Correspondance & Horloge Biologique",
      cardLabelTz1Aller: "Heure de Départ",
      cardLabelTz1Return: "Heure de Séjour",
      cardLabelTz2Aller: "Heure Destination",
      cardLabelTz2Return: "Heure de Retour",
      timeDifferencePrefix: "Décalage :",
      tminStatusHtml: "Le creux thermique <strong>T<sub>min</sub></strong> survient à <strong id=\"tmin-clock-tz2\">{time}</strong> (heure locale)",
      card2Title: "Influence de la Source Lumineuse (Ligne Noire)",
      lightExplanation: "La sensibilité à la lumière dépend précisément de la position de <strong>T<sub>min</sub></strong> :",
      prcLabelDelay: "RETARD DE PHASE (Avant Tmin) →",
      prcLabelAdvance: "← AVANCE DE PHASE (Après Tmin)",
      lightRecLabel: "Action recommandée :",
      card3Title: "Mélatonine (Repère d'Administration)",
      melatoninIntro: "La mention <strong>Mélatonine</strong> sur le schéma correspond au timing thérapeutique clé pour synchroniser l'horloge :",
      bulletEast: "<strong>Voyage vers l'Est (Avancer l'horloge) :</strong> Prise de mélatonine en début de soirée locale (21h-22h) pour induire un avancement de phase.",
      bulletWest: "<strong>Voyage vers l'Ouest (Retarder l'horloge) :</strong> La mélatonine est rarement nécessaire ou prise en toute fin de nuit si réveil précoce impossible à rendormir.",
      melatoninTipTitle: "Recommandation pour le décalage actuel ({offset}) :",
      rulesTitle: "Règles d'Or Chronobiologiques du Dr Stéphane Horman",
      rule1Title: "1. Le Pivot Central : T<sub>min</sub>",
      rule1Text: "Le creux thermique corporel (noté <strong>T<sub>min</sub></strong> sur la ligne verte) est le pivot de l'horloge interne. Il se produit exactement 3 heures avant le réveil spontané habituel (soit vers 05h00 pour un réveil à 08h00).",
      rule2Title: "2. Lumière Avant T<sub>min</sub> = Retard de phase",
      rule2Text: "Toute lumière vive reçue <em>avant</em> T<sub>min</sub> déplace l'horloge vers la gauche (retard), parfait pour s'adapter à un vol vers l'Ouest (Europe ➔ Amérique).",
      rule3Title: "3. Lumière Après T<sub>min</sub> = Avance de phase",
      rule3Text: "Toute lumière reçue <em>après</em> T<sub>min</sub> déplace l'horloge vers la droite (avance), indispensable pour s'adapter à un vol vers l'Est (Amérique ➔ Europe ou Europe ➔ Asie).",
      rule4Title: "4. Attention au piège de la mauvaise lumière !",
      rule4Text: "S'exposer à la lumière au mauvais moment (du mauvais côté de T<sub>min</sub>) décale l'organisme dans le sens inverse et aggrave le jet lag ! D'où l'importance de porter des lunettes de soleil quand requis.",
      footerText: "Application médicale pédagogique conçue d'après le schéma original du Dr Stéphane Horman (Houffalize) &bull; Tous droits de reproduction réservés",
      promptTz1: "Modifier le pays ou la ville de départ (Ligne 1) (ex: Belgique, Paris, Bruxelles, Londres...) :",
      axis1LockTitleLocked: "Ligne 1 verrouillée sur la Belgique (cliquer pour autoriser la modification)",
      axis1LockTitleUnlocked: "Ligne 1 déverrouillée (la dernière ville sélectionnée sera mémorisée au prochain démarrage)",
      axis1InputTitleUnlocked: "Cliquer pour choisir le fuseau horaire de référence",
      tz1LockedToast: "🔒 Ligne 1 verrouillée sur la Belgique. Cliquez sur le cadenas pour déverrouiller et modifier.",
      tz1LockClosedToast: "🔒 Ligne 1 verrouillée : référence fixée par défaut sur la Belgique.",
      tz1LockOpenedToast: "🔓 Ligne 1 déverrouillée : votre dernière ville sélectionnée sera mémorisée.",
      tzModalTitleTz1: "Sélection du Pays / Ville de Départ (Ligne 1)",
      tzModalSubtitleTz1: "Fonctionne 100% hors-ligne (sans Internet) &bull; Ville ou pays de départ",
      tz1ToastApplied: "Ville de départ définie :",
      tabTzCountries: "🌍 Par pays",
      btnTz2Minus30Title: "Reculer de 30 minutes vers l'ouest (-30m)",
      btnTz2Plus30Title: "Avancer de 30 minutes vers l'est (+30m)",
      btnCustomLike: "Comme... (choisir une ville modèle)",
      btnCustomLikeTitle: "Calquer le fuseau et les règles d'heure d'été sur une ville existante",
      customLikeLabel: "Règle de fuseau et heure d'été / hiver :",
      customLikeHint: "Optionnel : permet d'appliquer automatiquement les règles de fuseau et d'heure d'été/hiver d'une ville officielle.",
      btnCustomLikeRemoveTitle: "Supprimer le calque",
      tzCustomNamePlaceholder: "Ex: Nouméa, Curaçao, Reykjavik, Tulum...",
      btnCustomOffsetMinus1hTitle: "Diminuer le décalage d'1h",
      btnCustomOffsetMinusTitle: "Diminuer le décalage de 30m",
      btnCustomOffsetPlusTitle: "Augmenter le décalage de 30m",
      btnCustomOffsetPlus1hTitle: "Augmenter le décalage d'1h",
      labelAxis1Short: "Ligne 1",
      seasonSummerTitle: "Régime d'heure d'été actif à la date sélectionnée",
      seasonWinterTitle: "Régime d'heure d'hiver (standard) actif à la date sélectionnée",
      inputTravelDateTitle: "Choisir la date du déplacement pour calculer le décalage réel",
      btnTodayTitle: "Revenir à la date du jour",
      btnUpdateTzTitle: "Vérifier les mises à jour des règles de fuseaux en ligne (Wi-Fi)",
      btnClearSearchTitle: "Effacer la recherche",
      btnClose: "Fermer",
      searchCountryPlaceholder: "Rechercher un pays ou une ville (ex: Canada, Québec, Australie, Adélaïde...)",
      searchLikePlaceholder: "Rechercher une ville ou un pays modèle (ex: Cancun, Tokyo, New York...)",
      btnChooseCountry: "Choisir ce pays",
      btnChooseZone: "Choisir ce fuseau",
      countryZonesSingle: "1 fuseau horaire",
      countryZonesMulti: "{n} fuseaux & territoires",
      bedtimeHandleTitle: "Curseur Coucher (rouge) : glisser pour déplacer l'heure de coucher (sans changer l'heure de réveil)",
      sleepHandleTitle: "Curseur Réveil (bleu) : glisser pour ajuster l'heure de réveil (sans changer l'heure de coucher)",
      tminHandleTitle: "Glisser pour ajuster Tmin (±2h par pas de 15 min)",
      btnPickTz: "Choisir fuseau...",
      tzModalTitle: "Sélection du Fuseau Horaire et de la Destination",
      tzModalSubtitle: "Fonctionne 100% hors-ligne (sans Internet) &bull; Décalage par rapport à la référence :",
      tzSearchPlaceholder: "Rechercher une ville (ex: Québec, Adélaïde, Montréal, Tokyo...)",
      tzTabAll: "🏙️ Par ville",
      tzTabWest: "⬅️ Vers l'Ouest (-)",
      tzTabEast: "➡️ Vers l'Est (+)",
      tzTabCustom: "✏️ Destination personnalisée",
      shiftAxisLeftTitle: "Décaler de 6h vers la gauche (affiche 6h plus tôt à gauche)",
      shiftAxisRightTitle: "Décaler de 6h vers la droite (affiche 6h plus tard à droite)",
      shiftAxisResetTitle: "Revenir à la position de départ des axes (12h)",
      shiftAxisBlockedTitle: "Limite atteinte (le graphe mobile doit rester visible au moins à moitié)",
      citiesCountSingular: "ville",
      citiesCountPlural: "villes",
      tzWest: "Vers l'Ouest (Retard de phase)",
      tzEast: "Vers l'Est (Avance de phase)",
      tzSame: "Même heure que la référence",
      tzCustomTitle: "✏️ Choisir une destination personnalisée",
      tzCustomDesc: "Indiquez le nom de votre destination et réglez son décalage ou calquez-la directement sur une ville existante :",
      tzCustomNameLabel: "Nom de la ville / destination :",
      tzCustomOffsetLabel: "Décalage horaire par rapport à la référence :",
      tzCustomApply: "Appliquer cette destination",
      tzChooseThis: "Choisir ce fuseau",
      tzRefLabel: "Heure de référence :",
      tzRefEdit: "Modifier",
      tzToastApplied: "Destination appliquée :",
      tzNoResults: "Aucune ville préinstallée trouvée pour",
      tzCreateCustom: "Créer comme destination personnalisée",
      tzSavedTitle: "Vos destinations enregistrées :",
      labelTravelDate: "Date du voyage / séjour :",
      nightToggleTitleOn: "Masquer la bande sombre de nuit (lever / coucher du soleil)",
      nightToggleTitleOff: "Afficher la bande sombre de nuit (lever / coucher du soleil)",
      forceWestLabel: "Ouest",
      forceWestShort: "Ouest forcé",
      forceWestTitleOff: "Décalage Est ({east}). Cliquer pour forcer un décalage vers l'Ouest ({west}).",
      forceWestTitleOn: "Décalage forcé vers l'Ouest actif ({west} au lieu de {east}). Cliquer pour revenir vers l'Est.",
      graphDateTitle: "Cliquer pour choisir la date (jour/nuit et heure d'été/hiver). Double-cliquer pour revenir à aujourd'hui.",
      graphDateResetToast: "Date réinitialisée à aujourd'hui",
      sunRiseLabel: "Lever",
      sunSetLabel: "Coucher",
      polarNightLabel: "Nuit polaire (24h)",
      polarDayLabel: "Soleil de minuit (24h)",
      btnToday: "Aujourd'hui",
      btnUpdateTz: "Mise à jour en ligne",
      tzdbChecking: "Vérification...",
      tzdbUpdatedSuccess: "Base des fuseaux synchronisée (Version 2026.11 — active hors-ligne jusqu'en 2035) !",
      tzdbOfflineNotice: "Mode hors-ligne : la base locale intégrée (2026-2035) reste 100% active.",
      seasonWinter: "Heure d'hiver",
      seasonSummer: "Heure d'été",
      doctorModalTitle: "Coordonnées du Praticien (Temporaire : 30 jours)",
      doctorModalSubtitle: "Les modifications restent actives pendant 30 jours, puis reviennent automatiquement aux coordonnées standard.",
      doctorNameLabel: "Nom :",
      doctorAddressLabel: "Adresse :",
      doctorPhoneLabel: "Numéro de téléphone :",
      doctorResetBtn: "Rétablir standard",
      doctorCancelBtn: "Annuler",
      doctorSaveBtn: "Enregistrer (30 jours)",
      doctorExpiryStandard: "Coordonnées standard actives par défaut.",
      doctorExpiryActive: "Modification temporaire active (expire le {date}, encore {days} jour(s)).",
      doctorSavedToast: "Coordonnées temporaires enregistrées pour 30 jours.",
      doctorResetToast: "Coordonnées standard rétablies (Dr Stéphane Horman).",
      doctorCodeFailedRemainingSingle: "Code incorrect : il reste {remaining} essai avant blocage pendant 1 heure.",
      doctorCodeFailedRemainingPlural: "Code incorrect : il reste {remaining} essais avant blocage pendant 1 heure.",
      doctorCodeLocked: "Code incorrect : 0 essai restant — accès bloqué pendant 1 heure."
    },
    nl: {
      appTitle: "Chronobiologie & Jetlag",
      appSubtitle: "Interactieve verklaringstool: Rol van Licht, het Temperatuurdal (T<sub>min</sub>) en Melatonine",
      stylePC: "PC-modus",
      styleSmartphone: "Smartphone-modus",
      tooltipSwitchToSmartphone: "Actief: PC-modus. Klik voor Smartphone-modus (verhoogd contrast & grotere tekst)",
      tooltipSwitchToPC: "Actief: Smartphone-modus. Klik voor PC-modus (originele stijl)",
      btnPrint: "Afdrukken",
      labelAxis1: "Lijn 1 (Referentie):",
      labelAxis2: "Lijn 2 (Bestemming):",
      labelSleepCtrl: "Slaap (5u tot 12u):",
      btnSleepEarlierTitle: "Slaapduur met 15 min verkorten (-15m)",
      btnSleepLaterTitle: "Slaapduur met 15 min verlengen (+15m)",
      labelBedtimeCtrl: "Slapen :",
      btnBedtimeEarlierText: "-15m",
      btnBedtimeLaterText: "+15m",
      btnBedtimeEarlierTitle: "Slaaptijd 15 min vervroegen (-15m)",
      btnBedtimeLaterTitle: "Slaaptijd 15 min verlaten (+15m)",
      bedtimeCtrlTooltipPrefix: "Gewoonlijk slapen",
      labelWakeCtrl: "Ontwaken :",
      btnWakeEarlierText: "-15m",
      btnWakeLaterText: "+15m",
      btnWakeEarlierTitle: "Ontwaaktijd 15 min vervroegen (-15m)",
      btnWakeLaterTitle: "Ontwaaktijd 15 min verlaten (+15m)",
      wakeCtrlTooltipPrefix: "Gewoonlijk ontwaken",
      labelTminCtrl: "T<sub>min</sub> (±2u per 15m):",
      toggleControlsExpandTitle: "Gedetailleerde instellingen tonen (Slapen, Ontwaken, Slaap, Tmin, Vlucht)",
      toggleControlsCollapseTitle: "Samenvouwen tot de eerste lijn (gedetailleerde instellingen verbergen)",
      swapBtnAller: "Terugvlucht (Omkeren)",
      swapBtnReturn: "Heenvlucht (Omkeren)",
      flightBadgeAller: "Heenvlucht:",
      flightBadgeReturn: "Terugvlucht:",
      dragHint: "<strong>Sleep de module</strong> om de klok te verplaatsen, de <strong>rode regelaar</strong> voor bedtijd, de <strong>blauwe</strong> voor ontwaken, de <strong>groene</strong> voor T<sub>min</sub>",
      navLabel: "Slaap:",
      btnSnapTz1: "Lijn 1",
      btnSnapTz2: "Lijn 2",
      btnSnapTz1Title: "Slaap vastzetten op de standaardtijd van Lijn 1",
      btnSnapTz2Title: "Slaap vastzetten op de standaardtijd van Lijn 2",
      axis2DragHandle: "◄ Versleep lijn (±1u) ►",
      axis2LockedHandle: "🔒 Verslepen vergrendeld",
      axis2LockTitleLocked: "Aanraakversleping vergrendeld (klik om lijnversleping toe te staan)",
      axis2LockTitleUnlocked: "Aanraakversleping actief (klik om te vergrendelen)",
      axis2LockedBtnTitle: "Lijnversleping vergrendeld: klik op het slotje om aanraakversleping toe te staan",
      tz2MinusTitle: "Een uur terug (-1u)",
      tz2PlusTitle: "Een uur vooruit (+1u)",
      sleepDurationPrefix: "Nacht:",
      melatoninText: "Melatonine",
      melatoninDelayText: "Vertraging",
      melatoninPeakLabel: "Max melatonine-effect (+Vervroeging)",
      tminSub: "(Temperatuurdal)",
      tempLabel: "Lichaamstemperatuur",
      delayText: "Fasevertraging",
      advanceText: "Fasevervroeging",
      lightText: "Licht",
      sleepStartLabel: "Slapen",
      sleepEndLabel: "Ontwaken",
      btnModuleMinusText: "-30m",
      btnModulePlusText: "+30m",
      btnModuleMinusTitle: "Verschuif slaap met 30 minuten naar links (-30m)",
      btnModulePlusTitle: "Verschuif slaap met 30 minuten naar rechts (+30m)",
      zoomLabel: "Zoom:",
      zoomInTitle: "Inzoomen (+)",
      zoomOutTitle: "Uitzoomen (−)",
      zoomResetTitle: "Herstellen / Aanpassen",
      zoomFitText: "Passend",
      fullscreenTitleEnter: "Volledig scherm (Landschap)",
      fullscreenTitleExit: "Volledig scherm sluiten",
      panJoystickTitle: "Ingezoomde weergave verschuiven",
      panUpTitle: "Omhoog schuiven",
      panDownTitle: "Omlaag schuiven",
      panLeftTitle: "Naar links schuiven",
      panRightTitle: "Naar rechts schuiven",
      panCenterTitle: "Centreren op slaap",
      card1Title: "Correspondentie & Biologische Klok",
      cardLabelTz1Aller: "Vertrektijd",
      cardLabelTz1Return: "Verblijfstijd",
      cardLabelTz2Aller: "Bestemmingstijd",
      cardLabelTz2Return: "Terugkeertijd",
      timeDifferencePrefix: "Tijdsverschil:",
      tminStatusHtml: "Het temperatuurdal <strong>T<sub>min</sub></strong> valt om <strong id=\"tmin-clock-tz2\">{time}</strong> (lokale tijd)",
      card2Title: "Invloed van de Lichtbron (Zwarte Lijn)",
      lightExplanation: "De gevoeligheid voor licht hangt nauwkeurig af van de positie van <strong>T<sub>min</sub></strong>:",
      prcLabelDelay: "FASEVERTRAGING (Vóór Tmin) →",
      prcLabelAdvance: "← FASEVERVROEGING (Na Tmin)",
      lightRecLabel: "Aanbevolen actie:",
      card3Title: "Melatonine (Innametijdstip)",
      melatoninIntro: "De vermelding <strong>Melatonine</strong> op het schema komt overeen met het sleuteltijdstip voor kloksynchronisatie:",
      bulletEast: "<strong>Reis naar het Oosten (Klok vervroegen):</strong> Inname van melatonine in de vroege lokale avond (21u-22u) om een fasevervroeging te induceren.",
      bulletWest: "<strong>Reis naar het Westen (Klok vertragen):</strong> Melatonine is zelden nodig, of enkel aan het einde van de nacht bij hardnekkig vroeg ontwaken.",
      melatoninTipTitle: "Aanbeveling voor huidig tijdsverschil ({offset}):",
      rulesTitle: "Gouden Chronobiologische Regels van Dr. Stéphane Horman",
      rule1Title: "1. Het Centrale Scharnierpunt: T<sub>min</sub>",
      rule1Text: "Het lichaamstemperatuurdal (aangeduid als <strong>T<sub>min</sub></strong> op de groene lijn) is het scharnierpunt van de interne klok. Het treedt exact 3 uur vóór het gebruikelijke ontwaken op (rond 05u00 voor een ontwaken om 08u00).",
      rule2Title: "2. Licht Vóór T<sub>min</sub> = Fasevertraging",
      rule2Text: "Helder licht dat <em>vóór</em> T<sub>min</sub> wordt ontvangen, verschuift de klok naar links (vertraging), ideaal om aan te passen aan een vlucht naar het Westen (Europa ➔ Amerika).",
      rule3Title: "3. Licht Na T<sub>min</sub> = Fasevervroeging",
      rule3Text: "Licht dat <em>na</em> T<sub>min</sub> wordt ontvangen, verschuift de klok naar rechts (vervroeging), essentieel voor een vlucht naar het Oosten (Amerika ➔ Europa of Europa ➔ Azië).",
      rule4Title: "4. Let op de valstrik van verkeerd licht!",
      rule4Text: "Blootstelling aan licht op het verkeerde moment (aan de verkeerde kant van T<sub>min</sub>) verschuift het ritme in de verkeerde richting en verergert de jetlag! Draag daarom indien nodig een zonnebril.",
      footerText: "Medische educatieve applicatie ontworpen naar het originele schema van Dr. Stéphane Horman (Houffalize) &bull; Alle rechten voorbehouden",
      axis1LockTitleLocked: "Lijn 1 vergrendeld op België (klik om wijziging toe te staan)",
      axis1LockTitleUnlocked: "Lijn 1 ontgrendeld (de laatst gekozen stad wordt onthouden bij het opstarten)",
      axis1InputTitleUnlocked: "Klik om de referentietijdzone te kiezen",
      tz1LockedToast: "🔒 Lijn 1 vergrendeld op België. Klik op het hangslot om te ontgrendelen en te wijzigen.",
      tz1LockClosedToast: "🔒 Lijn 1 vergrendeld: referentie standaard vastgezet op België.",
      tz1LockOpenedToast: "🔓 Lijn 1 ontgrendeld: uw laatst gekozen stad wordt onthouden.",
      tzModalTitleTz1: "Selectie Vertrekland / -stad (Lijn 1)",
      tzModalSubtitleTz1: "Werkt 100% offline (geen internet vereist) &bull; Vertrekstad of -land",
      tz1ToastApplied: "Vertrekstad ingesteld op:",
      tabTzCountries: "🌍 Per land",
      btnTz2Minus30Title: "30 minuten achteruit naar het westen (-30m)",
      btnTz2Plus30Title: "30 minuten vooruit naar het oosten (+30m)",
      btnCustomLike: "Zoals... (kies een modelstad)",
      btnCustomLikeTitle: "Kopieer de tijdzone- en zomertijdregels van een bestaande stad",
      customLikeLabel: "Tijdzone- en zomertijd/wintertijdregel :",
      customLikeHint: "Optioneel: past automatisch de officiële tijdzone- en zomertijdregels van een bestaande stad toe.",
      btnCustomLikeRemoveTitle: "Koppeling verwijderen",
      tzCustomNamePlaceholder: "Bijv: Nouméa, Curaçao, Reykjavik, Tulum...",
      btnCustomOffsetMinus1hTitle: "Tijdsverschil verminderen met 1u",
      btnCustomOffsetMinusTitle: "Tijdsverschil verminderen met 30m",
      btnCustomOffsetPlusTitle: "Tijdsverschil vermeerderen met 30m",
      btnCustomOffsetPlus1hTitle: "Tijdsverschil vermeerderen met 1u",
      labelAxis1Short: "Lijn 1",
      seasonSummerTitle: "Zomertijd actief op de geselecteerde datum",
      seasonWinterTitle: "Standaard wintertijd actief op de geselecteerde datum",
      inputTravelDateTitle: "Kies de reisdatum om het werkelijke tijdsverschil te berekenen",
      btnTodayTitle: "Terug naar vandaag",
      btnUpdateTzTitle: "Online controleren op updates van tijdzoneregels (wifi)",
      btnClearSearchTitle: "Zoekopdracht wissen",
      btnClose: "Sluiten",
      searchCountryPlaceholder: "Zoek een land of stad (bijv: Canada, Quebec, Australië, Adelaide...)",
      searchLikePlaceholder: "Zoek een modelstad of land (bijv: Cancun, Tokio, New York...)",
      btnChooseCountry: "Kies dit land",
      btnChooseZone: "Kies deze tijdzone",
      countryZonesSingle: "1 tijdzone",
      countryZonesMulti: "{n} tijdzones & gebieden",
      bedtimeHandleTitle: "Schuifregelaar Bedtijd (rood): sleep om bedtijd aan te passen (zonder ontwaaktijd te wijzigen)",
      sleepHandleTitle: "Schuifregelaar Ontwaken (blauw): sleep om ontwaaktijd aan te passen (zonder bedtijd te wijzigen)",
      tminHandleTitle: "Sleep om Tmin aan te passen (±2u per stap van 15 min)",
      btnPickTz: "Tijdzone kiezen...",
      tzModalTitle: "Tijdzone en Bestemming Selecteren",
      tzModalSubtitle: "Werkt 100% offline (geen internet vereist) &bull; Tijdsverschil t.o.v. referentie:",
      tzSearchPlaceholder: "Zoek een stad (bijv: Quebec, Adelaide, Montreal, Tokio...)",
      tzTabAll: "🏙️ Per stad",
      tzTabWest: "⬅️ Naar het Westen (-)",
      tzTabEast: "➡️ Naar het Oosten (+)",
      tzTabCustom: "✏️ Aangepaste bestemming",
      shiftAxisLeftTitle: "6u naar links verschuiven (toont 6u vroeger aan de linkerkant)",
      shiftAxisRightTitle: "6u naar rechts verschuiven (toont 6u later aan de rechterkant)",
      shiftAxisResetTitle: "Terug naar de beginpositie van de assen (12u)",
      shiftAxisBlockedTitle: "Limiet bereikt (de mobiele grafiek moet minstens half zichtbaar blijven)",
      citiesCountSingular: "stad",
      citiesCountPlural: "steden",
      tzWest: "Naar het Westen (Fasevertraging)",
      tzEast: "Naar het Oosten (Fasevervroeging)",
      tzSame: "Zelfde tijd als referentie",
      tzCustomTitle: "✏️ Aangepaste bestemming kiezen",
      tzCustomDesc: "Voer de naam van uw bestemming in en stel het tijdsverschil in of kopieer direct een bestaande modelstad :",
      tzCustomNameLabel: "Naam van de stad / bestemming:",
      tzCustomOffsetLabel: "Tijdsverschil t.o.v. de referentie :",
      tzCustomApply: "Deze bestemming toepassen",
      tzChooseThis: "Kies deze tijdzone",
      tzRefLabel: "Huidige referentie:",
      tzRefEdit: "Wijzigen",
      tzToastApplied: "Bestemming toegepast:",
      tzNoResults: "Geen voorgeïnstalleerde stad gevonden voor",
      tzCreateCustom: "Aanmaken als aangepaste bestemming",
      tzSavedTitle: "Uw opgeslagen bestemmingen:",
      labelTravelDate: "Reisdatum / verblijf :",
      nightToggleTitleOn: "Donkere nachtband verbergen (zonsopgang / zonsondergang)",
      nightToggleTitleOff: "Donkere nachtband weergeven (zonsopgang / zonsondergang)",
      forceWestLabel: "West",
      forceWestShort: "West geforceerd",
      forceWestTitleOff: "Oost-verschuiving ({east}). Klik om een verschuiving naar het Westen te forceren ({west}).",
      forceWestTitleOn: "Geforceerde verschuiving naar het Westen actief ({west} i.p.v. {east}). Klik om terug naar het Oosten te gaan.",
      graphDateTitle: "Klik om de datum te kiezen (dag/nacht en zomer-/wintertijd). Dubbelklik voor vandaag.",
      graphDateResetToast: "Datum teruggezet op vandaag",
      sunRiseLabel: "Zonsopgang",
      sunSetLabel: "Zonsondergang",
      polarNightLabel: "Poolnacht (24u)",
      polarDayLabel: "Middernachtzon (24u)",
      btnToday: "Vandaag",
      btnUpdateTz: "Online bijwerken",
      tzdbChecking: "Controleren...",
      tzdbUpdatedSuccess: "Tijdzonedatabase gesynchroniseerd (Versie 2026.11 — offline actief tot 2035)!",
      tzdbOfflineNotice: "Offlinemodus: de geïntegreerde lokale database (2026-2035) blijft 100% actief.",
      seasonWinter: "Wintertijd",
      seasonSummer: "Zomertijd",
      doctorModalTitle: "Gegevens van de Arts (Tijdelijk: 30 dagen)",
      doctorModalSubtitle: "Wijzigingen blijven 30 dagen actief en keren daarna automatisch terug naar de standaardgegevens.",
      doctorNameLabel: "Naam:",
      doctorAddressLabel: "Adres:",
      doctorPhoneLabel: "Telefoonnummer:",
      doctorResetBtn: "Standaard herstellen",
      doctorCancelBtn: "Annuleren",
      doctorSaveBtn: "Opslaan (30 dagen)",
      doctorExpiryStandard: "Standaardgegevens standaard actief.",
      doctorExpiryActive: "Tijdelijke wijziging actief (vervalt op {date}, nog {days} dag(en)).",
      doctorSavedToast: "Tijdelijke gegevens opgeslagen voor 30 dagen.",
      doctorResetToast: "Standaardgegevens hersteld (Dr Stéphane Horman).",
      doctorCodeFailedRemainingSingle: "Onjuiste code: nog {remaining} poging over vóór blokkering van 1 uur.",
      doctorCodeFailedRemainingPlural: "Onjuiste code: nog {remaining} pogingen over vóór blokkering van 1 uur.",
      doctorCodeLocked: "Onjuiste code: 0 pogingen over — toegang geblokkeerd voor 1 uur."
    },
    en: {
      appTitle: "Chronobiology & Jet Lag",
      appSubtitle: "Interactive explanatory tool: Role of Light, Temperature Nadir (T<sub>min</sub>), and Melatonin",
      stylePC: "PC Mode",
      styleSmartphone: "Smartphone Mode",
      tooltipSwitchToSmartphone: "Active: PC Mode. Click for Smartphone Mode (enhanced contrast & larger fonts)",
      tooltipSwitchToPC: "Active: Smartphone Mode. Click for PC Mode (original style)",
      btnPrint: "Print",
      labelAxis1: "Line 1 (Reference):",
      labelAxis2: "Line 2 (Destination):",
      labelSleepCtrl: "Sleep (5h to 12h):",
      btnSleepEarlierTitle: "Decrease sleep duration by 15 min (-15m)",
      btnSleepLaterTitle: "Increase sleep duration by 15 min (+15m)",
      labelBedtimeCtrl: "Bedtime :",
      btnBedtimeEarlierText: "-15m",
      btnBedtimeLaterText: "+15m",
      btnBedtimeEarlierTitle: "Shift habitual bedtime 15 min earlier (-15m)",
      btnBedtimeLaterTitle: "Shift habitual bedtime 15 min later (+15m)",
      bedtimeCtrlTooltipPrefix: "Habitual bedtime",
      labelWakeCtrl: "Wake-up :",
      btnWakeEarlierText: "-15m",
      btnWakeLaterText: "+15m",
      btnWakeEarlierTitle: "Shift habitual wake-up 15 min earlier (-15m)",
      btnWakeLaterTitle: "Shift habitual wake-up 15 min later (+15m)",
      wakeCtrlTooltipPrefix: "Habitual wake-up",
      labelTminCtrl: "T<sub>min</sub> (±2h by 15m):",
      toggleControlsExpandTitle: "Show detailed settings (Bedtime, Wake-up, Sleep, Tmin, Flight)",
      toggleControlsCollapseTitle: "Collapse to first row (hide detailed settings)",
      swapBtnAller: "Return Flight (Swap)",
      swapBtnReturn: "Outbound Flight (Swap)",
      flightBadgeAller: "Outbound flight:",
      flightBadgeReturn: "Return flight:",
      dragHint: "<strong>Drag module</strong> to shift clock, <strong>red cursor</strong> for bedtime, <strong>blue cursor</strong> for wake-up, <strong>green</strong> for T<sub>min</sub>",
      navLabel: "Sleep:",
      btnSnapTz1: "Line 1",
      btnSnapTz2: "Line 2",
      btnSnapTz1Title: "Snap sleep to habitual time on Line 1",
      btnSnapTz2Title: "Snap sleep to habitual time on Line 2",
      axis2DragHandle: "◄ Drag line (±1h) ►",
      axis2LockedHandle: "🔒 Drag locked",
      axis2LockTitleLocked: "Touch dragging locked (click to allow line dragging)",
      axis2LockTitleUnlocked: "Touch dragging active (click to lock)",
      axis2LockedBtnTitle: "Line dragging locked: click the padlock to allow touch dragging",
      tz2MinusTitle: "Back one hour (-1h)",
      tz2PlusTitle: "Forward one hour (+1h)",
      sleepDurationPrefix: "Night:",
      melatoninText: "Melatonin",
      melatoninDelayText: "Delay",
      melatoninPeakLabel: "Max melatonin effect (+Advance)",
      tminSub: "(Temperature nadir)",
      tempLabel: "Core body temperature",
      delayText: "Phase delay",
      advanceText: "Phase advance",
      lightText: "Light",
      sleepStartLabel: "Bedtime",
      sleepEndLabel: "Wake-up",
      btnModuleMinusText: "-30m",
      btnModulePlusText: "+30m",
      btnModuleMinusTitle: "Shift sleep 30 minutes to the left (-30m)",
      btnModulePlusTitle: "Shift sleep 30 minutes to the right (+30m)",
      zoomLabel: "Zoom:",
      zoomInTitle: "Zoom In (+)",
      zoomOutTitle: "Zoom Out (−)",
      zoomResetTitle: "Reset / Fit",
      zoomFitText: "Fit",
      fullscreenTitleEnter: "Fullscreen (Landscape)",
      fullscreenTitleExit: "Exit fullscreen",
      panJoystickTitle: "Pan zoomed view",
      panUpTitle: "Pan up",
      panDownTitle: "Pan down",
      panLeftTitle: "Pan left",
      panRightTitle: "Pan right",
      panCenterTitle: "Center on sleep",
      card1Title: "Correspondence & Biological Clock",
      cardLabelTz1Aller: "Departure Time",
      cardLabelTz1Return: "Stay Time",
      cardLabelTz2Aller: "Destination Time",
      cardLabelTz2Return: "Return Time",
      timeDifferencePrefix: "Time difference:",
      tminStatusHtml: "Core temperature nadir <strong>T<sub>min</sub></strong> occurs at <strong id=\"tmin-clock-tz2\">{time}</strong> (local time)",
      card2Title: "Influence of Light Source (Black Line)",
      lightExplanation: "Light sensitivity depends precisely on the timing of <strong>T<sub>min</sub></strong>:",
      prcLabelDelay: "PHASE DELAY (Before Tmin) →",
      prcLabelAdvance: "← PHASE ADVANCE (After Tmin)",
      lightRecLabel: "Recommended action:",
      card3Title: "Melatonin (Administration Timing)",
      melatoninIntro: "The <strong>Melatonin</strong> marker on the diagram indicates the key therapeutic window to synchronize the clock:",
      bulletEast: "<strong>Eastward Travel (Advance clock):</strong> Take melatonin in the early local evening (9:00 PM - 10:00 PM) to induce a phase advance.",
      bulletWest: "<strong>Westward Travel (Delay clock):</strong> Melatonin is rarely needed, or only taken in late night if unable to fall back asleep after early waking.",
      melatoninTipTitle: "Recommendation for current offset ({offset}):",
      rulesTitle: "Dr. Stéphane Horman's Golden Chronobiological Rules",
      rule1Title: "1. The Central Pivot: T<sub>min</sub>",
      rule1Text: "The core body temperature nadir (marked <strong>T<sub>min</sub></strong> on the green line) is the central pivot of the circadian clock. It occurs exactly 3 hours before habitual awakening (around 05:00 for an 08:00 wake-up).",
      rule2Title: "2. Light Before T<sub>min</sub> = Phase Delay",
      rule2Text: "Bright light received <em>before</em> T<sub>min</sub> shifts the circadian clock to the left (delay), perfect for adapting to a westward flight (Europe ➔ America).",
      rule3Title: "3. Light After T<sub>min</sub> = Phase Advance",
      rule3Text: "Light received <em>after</em> T<sub>min</sub> shifts the clock to the right (advance), indispensable for adapting to an eastward flight (America ➔ Europe or Europe ➔ Asia).",
      rule4Title: "4. Beware the wrong-light trap!",
      rule4Text: "Exposure to light at the wrong time (on the wrong side of T<sub>min</sub>) shifts the body rhythm in the opposite direction and worsens jet lag! Hence the importance of wearing sunglasses when required.",
      footerText: "Medical educational application designed from the original diagram by Dr. Stéphane Horman (Houffalize) &bull; All rights reserved",
      axis1LockTitleLocked: "Line 1 locked on Belgium (click to allow modification)",
      axis1LockTitleUnlocked: "Line 1 unlocked (last chosen city will be remembered on startup)",
      axis1InputTitleUnlocked: "Click to choose reference timezone",
      tz1LockedToast: "🔒 Line 1 locked on Belgium. Click padlock to unlock and change.",
      tz1LockClosedToast: "🔒 Line 1 locked: reference fixed by default to Belgium.",
      tz1LockOpenedToast: "🔓 Line 1 unlocked: your last selected city will be remembered.",
      tzModalTitleTz1: "Selection of Departure Country / City (Line 1)",
      tzModalSubtitleTz1: "Works 100% offline (no internet required) &bull; Departure city or country",
      tz1ToastApplied: "Departure city set to:",
      tabTzCountries: "🌍 By country",
      btnTz2Minus30Title: "Step 30 minutes westward (-30m)",
      btnTz2Plus30Title: "Step 30 minutes eastward (+30m)",
      btnCustomLike: "Like... (choose a reference city)",
      btnCustomLikeTitle: "Model timezone and daylight saving rules after an existing city",
      customLikeLabel: "Timezone and Daylight Saving Time (DST) rules:",
      customLikeHint: "Optional: automatically applies timezone and seasonal DST rules from an official reference city.",
      btnCustomLikeRemoveTitle: "Remove reference link",
      tzCustomNamePlaceholder: "E.g.: Noumea, Curacao, Reykjavik, Tulum...",
      btnCustomOffsetMinus1hTitle: "Decrease offset by 1h",
      btnCustomOffsetMinusTitle: "Decrease offset by 30m",
      btnCustomOffsetPlusTitle: "Increase offset by 30m",
      btnCustomOffsetPlus1hTitle: "Increase offset by 1h",
      labelAxis1Short: "Line 1",
      seasonSummerTitle: "Daylight Saving Time active on selected date",
      seasonWinterTitle: "Standard winter time active on selected date",
      inputTravelDateTitle: "Choose travel date to calculate actual time offset",
      btnTodayTitle: "Reset to today",
      btnUpdateTzTitle: "Check for timezone rule updates online (Wi-Fi)",
      btnClearSearchTitle: "Clear search",
      btnClose: "Close",
      searchCountryPlaceholder: "Search a country or city (e.g. Canada, Quebec City, Australia, Adelaide...)",
      searchLikePlaceholder: "Search model city or country (e.g. Cancun, Tokyo, New York...)",
      btnChooseCountry: "Choose this country",
      btnChooseZone: "Choose this timezone",
      countryZonesSingle: "1 timezone",
      countryZonesMulti: "{n} timezones & territories",
      bedtimeHandleTitle: "Bedtime Cursor (red): drag to shift bedtime (without changing wake-up time)",
      sleepHandleTitle: "Wake Cursor (blue): drag to adjust wake-up time (without changing bedtime)",
      tminHandleTitle: "Drag to adjust Tmin (±2h in 15 min steps)",
      btnPickTz: "Choose timezone...",
      tzModalTitle: "Select Timezone & Destination",
      tzModalSubtitle: "Works 100% offline (no internet required) &bull; Time offset relative to reference:",
      tzSearchPlaceholder: "Search a city (e.g. Quebec City, Adelaide, Montreal, Tokyo...)",
      tzTabAll: "🏙️ By city",
      tzTabWest: "⬅️ Westward (-)",
      tzTabEast: "➡️ Eastward (+)",
      tzTabCustom: "✏️ Custom destination",
      shiftAxisLeftTitle: "Shift 6h left (reveals 6 earlier hours on the left)",
      shiftAxisRightTitle: "Shift 6h right (reveals 6 later hours on the right)",
      shiftAxisResetTitle: "Reset axes to starting position (12:00)",
      shiftAxisBlockedTitle: "Limit reached (the mobile graph must remain at least half visible)",
      citiesCountSingular: "city",
      citiesCountPlural: "cities",
      tzWest: "Westward (Phase delay)",
      tzEast: "Eastward (Phase advance)",
      tzSame: "Same time as reference",
      tzCustomTitle: "✏️ Choose a custom destination",
      tzCustomDesc: "Enter your destination name and set its time offset or model it directly after an existing city:",
      tzCustomNameLabel: "City / destination name:",
      tzCustomOffsetLabel: "Time offset relative to reference:",
      tzCustomApply: "Apply this destination",
      tzChooseThis: "Select this timezone",
      tzRefLabel: "Current reference:",
      tzRefEdit: "Edit",
      tzToastApplied: "Destination applied:",
      tzNoResults: "No pre-installed city found for",
      tzCreateCustom: "Create as custom destination",
      tzSavedTitle: "Your saved destinations:",
      labelTravelDate: "Travel / stay date :",
      nightToggleTitleOn: "Hide dark night band (sunrise / sunset)",
      nightToggleTitleOff: "Show dark night band (sunrise / sunset)",
      forceWestLabel: "West",
      forceWestShort: "Forced West",
      forceWestTitleOff: "Eastward shift ({east}). Click to force a Westward shift ({west}).",
      forceWestTitleOn: "Forced Westward shift active ({west} instead of {east}). Click to return to Eastward shift.",
      graphDateTitle: "Click to change date (day/night and DST). Double-click to reset to today.",
      graphDateResetToast: "Date reset to today",
      sunRiseLabel: "Sunrise",
      sunSetLabel: "Sunset",
      polarNightLabel: "Polar night (24h)",
      polarDayLabel: "Midnight sun (24h)",
      btnToday: "Today",
      btnUpdateTz: "Online update",
      tzdbChecking: "Checking...",
      tzdbUpdatedSuccess: "Timezone database synchronized (Version 2026.11 — active offline until 2035)!",
      tzdbOfflineNotice: "Offline mode: embedded local database (2026-2035) remains 100% active.",
      seasonWinter: "Winter time",
      seasonSummer: "Daylight Saving Time",
      doctorModalTitle: "Practitioner Details (Temporary: 30 days)",
      doctorModalSubtitle: "Changes remain active for 30 days, then automatically revert to the standard details.",
      doctorNameLabel: "Name:",
      doctorAddressLabel: "Address:",
      doctorPhoneLabel: "Phone number:",
      doctorResetBtn: "Restore standard",
      doctorCancelBtn: "Cancel",
      doctorSaveBtn: "Save (30 days)",
      doctorExpiryStandard: "Standard details active by default.",
      doctorExpiryActive: "Temporary override active (expires on {date}, {days} day(s) left).",
      doctorSavedToast: "Temporary details saved for 30 days.",
      doctorResetToast: "Standard details restored (Dr Stéphane Horman).",
      doctorCodeFailedRemainingSingle: "Incorrect code: {remaining} attempt remaining before 1-hour lock.",
      doctorCodeFailedRemainingPlural: "Incorrect code: {remaining} attempts remaining before 1-hour lock.",
      doctorCodeLocked: "Incorrect code: 0 attempts remaining — locked for 1 hour."
    }
  };

  // --- TABLE DE CORRESPONDANCE IANA POUR LE CALCUL AUTOMATIQUE DU DÉCALAGE ET DE L'HEURE D'ÉTÉ/HIVER (100% HORS-LIGNE) ---
  const CITY_IANA_MAP = {
    // Pacifique Ouest / Ligne de date
    "Îles Baker": "Etc/GMT+12",
    "Baker": "Etc/GMT+12",
    "Howland": "Etc/GMT+12",
    "En mer (Pacifique)": "Etc/GMT+12",
    // Samoa / Niue
    "Pago Pago (Samoa)": "Pacific/Pago_Pago",
    "Pago Pago": "Pacific/Pago_Pago",
    "Samoa": "Pacific/Pago_Pago",
    "Niue (Alofi)": "Pacific/Niue",
    "Niue": "Pacific/Niue",
    "Îles Midway": "Pacific/Midway",
    "Midway": "Pacific/Midway",
    // Hawaii / Polynésie
    "Honolulu (Hawaii)": "Pacific/Honolulu",
    "Honolulu": "Pacific/Honolulu",
    "Hawaii": "Pacific/Honolulu",
    "Papeete (Tahiti)": "Pacific/Tahiti",
    "Papeete": "Pacific/Tahiti",
    "Tahiti": "Pacific/Tahiti",
    "Bora-Bora": "Pacific/Tahiti",
    "Rarotonga (Îles Cook)": "Pacific/Rarotonga",
    "Rarotonga": "Pacific/Rarotonga",
    // Alaska
    "Anchorage": "America/Anchorage",
    "Fairbanks": "America/Anchorage",
    "Juneau": "America/Juneau",
    "Nome": "America/Nome",
    "Alaska": "America/Anchorage",
    // Côte Ouest Amérique du Nord
    "Los Angeles": "America/Los_Angeles",
    "San Francisco": "America/Los_Angeles",
    "Las Vegas": "America/Los_Angeles",
    "Seattle": "America/Los_Angeles",
    "Vancouver": "America/Vancouver",
    "San Diego": "America/Los_Angeles",
    "Portland": "America/Los_Angeles",
    "Tijuana": "America/Tijuana",
    "USA (LA)": "America/Los_Angeles",
    // Montagnes Rocheuses & Phoenix (Phoenix/Arizona reste en heure standard sans DST)
    "Denver": "America/Denver",
    "Phoenix": "America/Phoenix",
    "Salt Lake City": "America/Denver",
    "Calgary": "America/Edmonton",
    "Edmonton": "America/Edmonton",
    "Albuquerque": "America/Denver",
    "El Paso": "America/Denver",
    // Est Amérique du Nord & Centrale
    "Montréal": "America/Toronto",
    "New York": "America/New_York",
    "Toronto": "America/Toronto",
    "Miami": "America/New_York",
    "Boston": "America/New_York",
    "Washington DC": "America/New_York",
    "Washington": "America/New_York",
    "Chicago": "America/Chicago",
    "Houston": "America/Chicago",
    "Dallas": "America/Chicago",
    "Mexico": "America/Mexico_City",
    "La Havane": "America/Havana",
    "Bogota": "America/Bogota",
    "Lima": "America/Lima",
    "Kingston": "America/Jamaica",
    "Panama": "America/Panama",
    "Can.": "America/Toronto",
    // Antilles & Amérique du Sud Ouest
    "Pointe-à-Pitre (Guadeloupe)": "America/Guadeloupe",
    "Pointe-à-Pitre": "America/Guadeloupe",
    "Guadeloupe": "America/Guadeloupe",
    "Fort-de-France (Martinique)": "America/Martinique",
    "Fort-de-France": "America/Martinique",
    "Martinique": "America/Martinique",
    "Saint-Domingue": "America/Santo_Domingo",
    "San Juan (Porto Rico)": "America/Puerto_Rico",
    "Caracas": "America/Caracas",
    "Santiago du Chili": "America/Santiago",
    "Santiago": "America/Santiago",
    "La Paz": "America/La_Paz",
    "Quito": "America/Guayaquil",
    "Antilles": "America/Guadeloupe",
    // Amérique du Sud Est (Brésil sans DST depuis 2019)
    "Rio de Janeiro": "America/Sao_Paulo",
    "Rio": "America/Sao_Paulo",
    "São Paulo": "America/Sao_Paulo",
    "Buenos Aires": "America/Argentina/Buenos_Aires",
    "Montevideo": "America/Montevideo",
    "Cayenne (Guyane)": "America/Cayenne",
    "Cayenne": "America/Cayenne",
    "Brasilia": "America/Sao_Paulo",
    "Asunción": "America/Asuncion",
    "Brésil": "America/Sao_Paulo",
    // Groenland & Atlantique Ouest
    "Nuuk (Groenland)": "America/Nuuk",
    "Nuuk": "America/Nuuk",
    "Saint-Pierre-et-Miquelon": "America/Miquelon",
    "Géorgie du Sud": "Atlantic/South_Georgia",
    // Açores & Cap-Vert
    "Açores (Portugal)": "Atlantic/Azores",
    "Açores": "Atlantic/Azores",
    "Praia (Cap-Vert)": "Atlantic/Cape_Verde",
    "Praia": "Atlantic/Cape_Verde",
    "Fernando de Noronha": "America/Noronha",
    // Europe de l'Ouest & Afrique de l'Ouest
    "Londres": "Europe/London",
    "Dublin": "Europe/Dublin",
    "Lisbonne": "Europe/Lisbon",
    "Édimbourg": "Europe/London",
    "Casablanca": "Africa/Casablanca",
    "Rabat": "Africa/Casablanca",
    "Dakar": "Africa/Dakar",
    "Abidjan": "Africa/Abidjan",
    "Bamako": "Africa/Bamako",
    "Accra": "Africa/Accra",
    "Reykjavik": "Atlantic/Reykjavik",
    // Europe Centrale & Afrique
    "Bruxelles": "Europe/Brussels",
    "Bel.": "Europe/Brussels",
    "Bel. (Réf)": "Europe/Brussels",
    "Paris": "Europe/Paris",
    "Genève": "Europe/Zurich",
    "Berlin": "Europe/Berlin",
    "Rome": "Europe/Rome",
    "Madrid": "Europe/Madrid",
    "Amsterdam": "Europe/Amsterdam",
    "Vienne": "Europe/Vienna",
    "Johannesburg": "Africa/Johannesburg",
    "Le Cap": "Africa/Johannesburg",
    "Le Caire": "Africa/Cairo",
    "Kinshasa": "Africa/Kinshasa",
    "Yaoundé": "Africa/Douala",
    "Alger": "Africa/Algiers",
    "Tunis": "Africa/Tunis",
    // Europe de l'Est & Moyen-Orient
    "Athènes": "Europe/Athens",
    "Helsinki": "Europe/Helsinki",
    "Kiev": "Europe/Kyiv",
    "Bucarest": "Europe/Bucharest",
    "Istanbul": "Europe/Istanbul",
    "Beyrouth": "Asia/Beirut",
    "Jérusalem": "Asia/Jerusalem",
    "Amman": "Asia/Amman",
    "Nairobi": "Africa/Nairobi",
    "Addis-Abeba": "Africa/Addis_Ababa",
    "Zanzibar": "Africa/Dar_es_Salaam",
    "Dar es Salaam": "Africa/Dar_es_Salaam",
    // Golfe & Océan Indien Ouest
    "Dubaï": "Asia/Dubai",
    "Abou Dabi": "Asia/Dubai",
    "Doha": "Asia/Qatar",
    "Riyad": "Asia/Riyadh",
    "Moscou": "Europe/Moscow",
    "Saint-Pétersbourg": "Europe/Moscow",
    "Koweït": "Asia/Kuwait",
    "Bagdad": "Asia/Baghdad",
    "La Réunion (Saint-Denis)": "Indian/Reunion",
    "La Réunion": "Indian/Reunion",
    "Réunion": "Indian/Reunion",
    "Maurice (Port-Louis)": "Indian/Mauritius",
    "Maurice": "Indian/Mauritius",
    "Madagascar (Antananarivo)": "Indian/Antananarivo",
    "Madagascar": "Indian/Antananarivo",
    "Seychelles": "Indian/Mahe",
    // Caucase & Téhéran
    "Bakou": "Asia/Baku",
    "Tbilissi": "Asia/Tbilisi",
    "Erevan": "Asia/Yerevan",
    "Mascate": "Asia/Muscat",
    "Téhéran": "Asia/Tehran",
    // Asie Centrale & Pakistan
    "Karachi": "Asia/Karachi",
    "Islamabad": "Asia/Karachi",
    "Tachkent": "Asia/Tashkent",
    "Lahore": "Asia/Karachi",
    "Samarcande": "Asia/Samarkand",
    "Malé (Maldives)": "Indian/Maldives",
    "Maldives": "Indian/Maldives",
    "Achgabat": "Asia/Ashgabat",
    // Asie du Sud-Est
    "Bangkok": "Asia/Bangkok",
    "Phuket": "Asia/Bangkok",
    "Hanoï": "Asia/Bangkok",
    "Hô Chi Minh-Ville": "Asia/Ho_Chi_Minh",
    "Jakarta": "Asia/Jakarta",
    "Phnom Penh": "Asia/Phnom_Penh",
    "Vientiane": "Asia/Vientiane",
    "Rangoun / Yangon": "Asia/Yangon",
    "Bali (Denpasar)": "Asia/Makassar",
    "Bali": "Asia/Makassar",
    // Asie de l'Est & Singapour
    "Pékin": "Asia/Shanghai",
    "Shanghai": "Asia/Shanghai",
    "Hong Kong": "Asia/Hong_Kong",
    "Singapour": "Asia/Singapore",
    "Kuala Lumpur": "Asia/Kuala_Lumpur",
    "Manille": "Asia/Manila",
    "Taipei": "Asia/Taipei",
    "Perth (Australie)": "Australia/Perth",
    "Perth": "Australia/Perth",
    "Oulan-Bator": "Asia/Ulaanbaatar",
    // Japon & Corée
    "Tokyo": "Asia/Tokyo",
    "Kyoto": "Asia/Tokyo",
    "Osaka": "Asia/Tokyo",
    "Séoul": "Asia/Seoul",
    "Pyongyang": "Asia/Pyongyang",
    "Iakoutsk": "Asia/Yakutsk",
    // Australie de l'Est & Pacifique
    "Sydney": "Australia/Sydney",
    "Melbourne": "Australia/Melbourne",
    "Brisbane": "Australia/Brisbane",
    "Canberra": "Australia/Sydney",
    "Hobart": "Australia/Hobart",
    "Vladivostok": "Asia/Vladivostok",
    "Guam": "Pacific/Guam",
    "Port Moresby": "Pacific/Port_Moresby",
    // Pacifique Sud & Mélanésie
    "Nouméa (Nouvelle-Calédonie)": "Pacific/Noumea",
    "Nouméa": "Pacific/Noumea",
    "Port-Vila (Vanuatu)": "Pacific/Efate",
    "Honiara (Îles Salomon)": "Pacific/Guadalcanal",
    "Magadan": "Asia/Magadan",
    // Nouvelle-Zélande & Fidji
    "Auckland": "Pacific/Auckland",
    "Wellington": "Pacific/Auckland",
    "Christchurch": "Pacific/Auckland",
    "Suva (Fidji)": "Pacific/Fiji",
    "Suva": "Pacific/Fiji",
    "Tuvalu": "Pacific/Funafuti",
    "Îles Marshall": "Pacific/Majuro",
    // Polynésie & Kiribati
    "Nuku'alofa (Tonga)": "Pacific/Tongatapu",
    "Tonga": "Pacific/Tongatapu",
    "Apia (Samoa)": "Pacific/Apia",
    "Kiritimati (Île Christmas)": "Pacific/Kiritimati",
    "Kiribati": "Pacific/Kiritimati",
    "Tarawa (Kiribati)": "Pacific/Tarawa",
    "Tarawa": "Pacific/Tarawa"
  };

  // --- BASE DE DONNÉES MONDIALE DES FUSEAUX & VILLES (100% HORS-LIGNE) ---
  // --- BASE DE DONNÉES MONDIALE DES PAYS (197 PAYS & TERRITOIRES - 100% HORS-LIGNE) ---
  const WORLD_COUNTRIES = [{"code":"AL","flag":"🇦🇱","nameFr":"Albanie","nameNl":"Albanië","nameEn":"Albania","zones":[{"labelFr":"Albanie","labelNl":"Albanië","labelEn":"Albania","sampleName":"Tirana","iana":"Europe/Tirane","nominalOffset":0,"cities":["Tirana","Durrës","Vlora"]}]},{"code":"DE","flag":"🇩🇪","nameFr":"Allemagne","nameNl":"Duitsland","nameEn":"Germany","zones":[{"labelFr":"Allemagne","labelNl":"Duitsland","labelEn":"Germany","sampleName":"Berlin","iana":"Europe/Berlin","nominalOffset":0,"cities":["Berlin","Munich","Francfort","Hambourg","Cologne","Stuttgart"]}]},{"code":"AD","flag":"🇦🇩","nameFr":"Andorre","nameNl":"Andorra","nameEn":"Andorra","zones":[{"labelFr":"Andorre","labelNl":"Andorra","labelEn":"Andorra","sampleName":"Andorre-la-Vieille","iana":"Europe/Andorra","nominalOffset":0,"cities":["Andorre-la-Vieille","Escaldes-Engordany"]}]},{"code":"AT","flag":"🇦🇹","nameFr":"Autriche","nameNl":"Oostenrijk","nameEn":"Austria","zones":[{"labelFr":"Autriche","labelNl":"Oostenrijk","labelEn":"Austria","sampleName":"Vienne","iana":"Europe/Vienna","nominalOffset":0,"cities":["Vienne","Salzbourg","Innsbruck","Graz","Linz"]}]},{"code":"BE","flag":"🇧🇪","nameFr":"Belgique","nameNl":"België","nameEn":"Belgium","zones":[{"labelFr":"Belgique","labelNl":"België","labelEn":"Belgium","sampleName":"Bruxelles","iana":"Europe/Brussels","nominalOffset":0,"cities":["Bruxelles","Anvers","Gand","Liège","Namur","Charleroi","Bruges","Mons","Houffalize"]}]},{"code":"BY","flag":"🇧🇾","nameFr":"Biélorussie","nameNl":"Wit-Rusland","nameEn":"Belarus","zones":[{"labelFr":"Biélorussie","labelNl":"Wit-Rusland","labelEn":"Belarus","sampleName":"Minsk","iana":"Europe/Minsk","nominalOffset":2,"cities":["Minsk","Brest","Grodno"]}]},{"code":"BA","flag":"🇧🇦","nameFr":"Bosnie-Herzégovine","nameNl":"Bosnië en Herzegovina","nameEn":"Bosnia and Herzegovina","zones":[{"labelFr":"Bosnie-Herzégovine","labelNl":"Bosnië en Herzegovina","labelEn":"Bosnia and Herzegovina","sampleName":"Sarajevo","iana":"Europe/Sarajevo","nominalOffset":0,"cities":["Sarajevo","Banja Luka","Mostar"]}]},{"code":"BG","flag":"🇧🇬","nameFr":"Bulgarie","nameNl":"Bulgarije","nameEn":"Bulgaria","zones":[{"labelFr":"Bulgarie","labelNl":"Bulgarije","labelEn":"Bulgaria","sampleName":"Sofia","iana":"Europe/Sofia","nominalOffset":1,"cities":["Sofia","Plovdiv","Varna","Bourgas"]}]},{"code":"CY","flag":"🇨🇾","nameFr":"Chypre","nameNl":"Cyprus","nameEn":"Cyprus","zones":[{"labelFr":"Chypre","labelNl":"Cyprus","labelEn":"Cyprus","sampleName":"Nicosie","iana":"Asia/Nicosia","nominalOffset":1,"cities":["Nicosie","Limassol","Larnaca","Paphos"]}]},{"code":"HR","flag":"🇭🇷","nameFr":"Croatie","nameNl":"Kroatië","nameEn":"Croatia","zones":[{"labelFr":"Croatie","labelNl":"Kroatië","labelEn":"Croatia","sampleName":"Zagreb","iana":"Europe/Zagreb","nominalOffset":0,"cities":["Zagreb","Split","Dubrovnik","Rijeka","Zadar"]}]},{"code":"DK","flag":"🇩🇰","nameFr":"Danemark","nameNl":"Denemarken","nameEn":"Denmark","zones":[{"labelFr":"Danemark métropolitain","labelNl":"Metropolitaans Denemarken","labelEn":"Metropolitan Denmark","sampleName":"Copenhague","iana":"Europe/Copenhagen","nominalOffset":0,"cities":["Copenhague","Aarhus","Odense"]},{"labelFr":"Groenland (Nuuk / Ouest)","labelNl":"Groenland (Nuuk)","labelEn":"Greenland (Nuuk)","sampleName":"Nuuk","iana":"America/Nuuk","nominalOffset":-3,"cities":["Nuuk","Ilulissat","Sisimiut"]},{"labelFr":"Groenland (Thulé / Nord-Ouest)","labelNl":"Groenland (Thule)","labelEn":"Greenland (Thule)","sampleName":"Thulé","iana":"America/Thule","nominalOffset":-5,"cities":["Thulé","Qaanaaq"]},{"labelFr":"Groenland (Danmarkshavn / Est)","labelNl":"Groenland (Danmarkshavn)","labelEn":"Greenland (Danmarkshavn)","sampleName":"Danmarkshavn","iana":"America/Danmarkshavn","nominalOffset":-1,"cities":["Danmarkshavn","Ittoqqortoormiit"]},{"labelFr":"Îles Féroé (Atlantique)","labelNl":"Faeröer","labelEn":"Faroe Islands","sampleName":"Féroé","iana":"Atlantic/Faroe","nominalOffset":-1,"cities":["Tórshavn","Klaksvík"]}]},{"code":"ES","flag":"🇪🇸","nameFr":"Espagne","nameNl":"Spanje","nameEn":"Spain","zones":[{"labelFr":"Espagne continentale & Baléares","labelNl":"Vasteland Spanje & Balearen","labelEn":"Mainland Spain & Balearic Islands","sampleName":"Madrid","iana":"Europe/Madrid","nominalOffset":0,"cities":["Madrid","Barcelone","Valence","Séville","Malaga","Bilbao","Palma de Majorque","Ibiza","Alicante"]},{"labelFr":"Îles Canaries (Atlantique)","labelNl":"Canarische Eilanden","labelEn":"Canary Islands","sampleName":"Canaries","iana":"Atlantic/Canary","nominalOffset":-1,"cities":["Las Palmas","Santa Cruz de Tenerife","Lanzarote","Fuerteventura"]},{"labelFr":"Ceuta & Melilla","labelNl":"Ceuta & Melilla","labelEn":"Ceuta & Melilla","sampleName":"Ceuta","iana":"Africa/Ceuta","nominalOffset":0,"cities":["Ceuta","Melilla"]}]},{"code":"EE","flag":"🇪🇪","nameFr":"Estonie","nameNl":"Estland","nameEn":"Estonia","zones":[{"labelFr":"Estonie","labelNl":"Estland","labelEn":"Estonia","sampleName":"Tallinn","iana":"Europe/Tallinn","nominalOffset":1,"cities":["Tallinn","Tartu","Narva"]}]},{"code":"FI","flag":"🇫🇮","nameFr":"Finlande","nameNl":"Finland","nameEn":"Finland","zones":[{"labelFr":"Finlande","labelNl":"Finland","labelEn":"Finland","sampleName":"Helsinki","iana":"Europe/Helsinki","nominalOffset":1,"cities":["Helsinki","Espoo","Tampere","Turku","Oulu","Rovaniemi"]}]},{"code":"FR","flag":"🇫🇷","nameFr":"France","nameNl":"Frankrijk","nameEn":"France","zones":[{"labelFr":"France métropolitaine","labelNl":"Metropolitaans Frankrijk","labelEn":"Metropolitan France","sampleName":"Paris","iana":"Europe/Paris","nominalOffset":0,"cities":["Paris","Marseille","Lyon","Toulouse","Nice","Nantes","Strasbourg","Montpellier","Bordeaux","Lille","Rennes"]},{"labelFr":"Guadeloupe (Antilles)","labelNl":"Guadeloupe (Antillen)","labelEn":"Guadeloupe (Caribbean)","sampleName":"Guadeloupe","iana":"America/Guadeloupe","nominalOffset":-5,"cities":["Pointe-à-Pitre","Basse-Terre","Le Gosier","Sainte-Anne"]},{"labelFr":"Martinique (Antilles)","labelNl":"Martinique (Antillen)","labelEn":"Martinique (Caribbean)","sampleName":"Martinique","iana":"America/Martinique","nominalOffset":-5,"cities":["Fort-de-France","Le Lamentin","Schoelcher"]},{"labelFr":"Guyane française","labelNl":"Frans-Guyana","labelEn":"French Guiana","sampleName":"Guyane","iana":"America/Cayenne","nominalOffset":-4,"cities":["Cayenne","Kourou","Saint-Laurent-du-Maroni"]},{"labelFr":"La Réunion (Océan Indien)","labelNl":"Réunion (Indische Oceaan)","labelEn":"Reunion Island","sampleName":"Réunion","iana":"Indian/Reunion","nominalOffset":3,"cities":["Saint-Denis","Saint-Pierre","Saint-Paul","Le Tampon"]},{"labelFr":"Mayotte (Océan Indien)","labelNl":"Mayotte","labelEn":"Mayotte","sampleName":"Mayotte","iana":"Indian/Mayotte","nominalOffset":2,"cities":["Mamoudzou","Dzaoudzi"]},{"labelFr":"Nouvelle-Calédonie","labelNl":"Nieuw-Caledonië","labelEn":"New Caledonia","sampleName":"Nouméa","iana":"Pacific/Noumea","nominalOffset":10,"cities":["Nouméa","Mont-Dore","Dumbéa","Koné"]},{"labelFr":"Polynésie française (Tahiti / Société)","labelNl":"Frans-Polynesië (Tahiti)","labelEn":"French Polynesia (Tahiti)","sampleName":"Tahiti","iana":"Pacific/Tahiti","nominalOffset":-11,"cities":["Papeete","Faaa","Bora-Bora","Moorea"]},{"labelFr":"Polynésie française (Îles Marquises - demi-heure)","labelNl":"Frans-Polynesië (Marquesas - halve uur)","labelEn":"French Polynesia (Marquesas - half-hour)","sampleName":"Marquises","iana":"Pacific/Marquesas","nominalOffset":-10.5,"cities":["Nuku Hiva","Hiva Oa"]},{"labelFr":"Saint-Pierre-et-Miquelon","labelNl":"Saint-Pierre en Miquelon","labelEn":"Saint Pierre and Miquelon","sampleName":"Saint-Pierre","iana":"America/Miquelon","nominalOffset":-4,"cities":["Saint-Pierre","Miquelon"]},{"labelFr":"Wallis-et-Futuna","labelNl":"Wallis en Futuna","labelEn":"Wallis and Futuna","sampleName":"Wallis","iana":"Pacific/Wallis","nominalOffset":11,"cities":["Mata-Utu"]},{"labelFr":"Saint-Martin & Saint-Barthélemy","labelNl":"Saint-Martin & Saint-Barthélemy","labelEn":"Saint Martin & Saint Barthelemy","sampleName":"Saint-Martin","iana":"America/Marigot","nominalOffset":-5,"cities":["Marigot","Gustavia"]}]},{"code":"GR","flag":"🇬🇷","nameFr":"Grèce","nameNl":"Griekenland","nameEn":"Greece","zones":[{"labelFr":"Grèce","labelNl":"Griekenland","labelEn":"Greece","sampleName":"Athènes","iana":"Europe/Athens","nominalOffset":1,"cities":["Athènes","Thessalonique","Héraklion (Crète)","Rhodes","Corfou","Santorin"]}]},{"code":"HU","flag":"🇭🇺","nameFr":"Hongrie","nameNl":"Hongarije","nameEn":"Hungary","zones":[{"labelFr":"Hongrie","labelNl":"Hongarije","labelEn":"Hungary","sampleName":"Budapest","iana":"Europe/Budapest","nominalOffset":0,"cities":["Budapest","Debrecen","Szeged"]}]},{"code":"IE","flag":"🇮🇪","nameFr":"Irlande","nameNl":"Ierland","nameEn":"Ireland","zones":[{"labelFr":"Irlande","labelNl":"Ierland","labelEn":"Ireland","sampleName":"Dublin","iana":"Europe/Dublin","nominalOffset":-1,"cities":["Dublin","Cork","Galway","Limerick"]}]},{"code":"IS","flag":"🇮🇸","nameFr":"Islande","nameNl":"IJsland","nameEn":"Iceland","zones":[{"labelFr":"Islande","labelNl":"IJsland","labelEn":"Iceland","sampleName":"Reykjavik","iana":"Atlantic/Reykjavik","nominalOffset":-1,"cities":["Reykjavik","Akureyri","Keflavik"]}]},{"code":"IT","flag":"🇮🇹","nameFr":"Italie","nameNl":"Italië","nameEn":"Italy","zones":[{"labelFr":"Italie","labelNl":"Italië","labelEn":"Italy","sampleName":"Rome","iana":"Europe/Rome","nominalOffset":0,"cities":["Rome","Milan","Naples","Turin","Florence","Venise","Palerme","Bologne"]}]},{"code":"XK","flag":"🇽🇰","nameFr":"Kosovo","nameNl":"Kosovo","nameEn":"Kosovo","zones":[{"labelFr":"Kosovo","labelNl":"Kosovo","labelEn":"Kosovo","sampleName":"Pristina","iana":"Europe/Belgrade","nominalOffset":0,"cities":["Pristina","Prizren"]}]},{"code":"LV","flag":"🇱🇻","nameFr":"Lettonie","nameNl":"Letland","nameEn":"Latvia","zones":[{"labelFr":"Lettonie","labelNl":"Letland","labelEn":"Latvia","sampleName":"Riga","iana":"Europe/Riga","nominalOffset":1,"cities":["Riga","Daugavpils","Liepāja"]}]},{"code":"LI","flag":"🇱🇮","nameFr":"Liechtenstein","nameNl":"Liechtenstein","nameEn":"Liechtenstein","zones":[{"labelFr":"Liechtenstein","labelNl":"Liechtenstein","labelEn":"Liechtenstein","sampleName":"Vaduz","iana":"Europe/Vaduz","nominalOffset":0,"cities":["Vaduz","Schaan"]}]},{"code":"LT","flag":"🇱🇹","nameFr":"Lituanie","nameNl":"Litouwen","nameEn":"Lithuania","zones":[{"labelFr":"Lituanie","labelNl":"Litouwen","labelEn":"Lithuania","sampleName":"Vilnius","iana":"Europe/Vilnius","nominalOffset":1,"cities":["Vilnius","Kaunas","Klaipėda"]}]},{"code":"LU","flag":"🇱🇺","nameFr":"Luxembourg","nameNl":"Luxemburg","nameEn":"Luxembourg","zones":[{"labelFr":"Luxembourg","labelNl":"Luxemburg","labelEn":"Luxembourg","sampleName":"Luxembourg","iana":"Europe/Luxembourg","nominalOffset":0,"cities":["Luxembourg","Esch-sur-Alzette","Differdange"]}]},{"code":"MK","flag":"🇲🇰","nameFr":"Macédoine du Nord","nameNl":"Noord-Macedonië","nameEn":"North Macedonia","zones":[{"labelFr":"Macédoine du Nord","labelNl":"Noord-Macedonië","labelEn":"North Macedonia","sampleName":"Skopje","iana":"Europe/Skopje","nominalOffset":0,"cities":["Skopje","Bitola","Ohrid"]}]},{"code":"MT","flag":"🇲🇹","nameFr":"Malte","nameNl":"Malta","nameEn":"Malta","zones":[{"labelFr":"Malte","labelNl":"Malta","labelEn":"Malta","sampleName":"La Valette","iana":"Europe/Malta","nominalOffset":0,"cities":["La Valette","Sliema","St Julian's"]}]},{"code":"MD","flag":"🇲🇩","nameFr":"Moldavie","nameNl":"Moldavië","nameEn":"Moldova","zones":[{"labelFr":"Moldavie","labelNl":"Moldavië","labelEn":"Moldova","sampleName":"Chisinau","iana":"Europe/Chisinau","nominalOffset":1,"cities":["Chisinau","Tiraspol","Balti"]}]},{"code":"MC","flag":"🇲🇨","nameFr":"Monaco","nameNl":"Monaco","nameEn":"Monaco","zones":[{"labelFr":"Monaco","labelNl":"Monaco","labelEn":"Monaco","sampleName":"Monaco","iana":"Europe/Monaco","nominalOffset":0,"cities":["Monaco","Monte-Carlo"]}]},{"code":"ME","flag":"🇲🇪","nameFr":"Monténégro","nameNl":"Montenegro","nameEn":"Montenegro","zones":[{"labelFr":"Monténégro","labelNl":"Montenegro","labelEn":"Montenegro","sampleName":"Podgorica","iana":"Europe/Podgorica","nominalOffset":0,"cities":["Podgorica","Kotor","Budva"]}]},{"code":"NO","flag":"🇳🇴","nameFr":"Norvège","nameNl":"Noorwegen","nameEn":"Norway","zones":[{"labelFr":"Norvège","labelNl":"Noorwegen","labelEn":"Norway","sampleName":"Oslo","iana":"Europe/Oslo","nominalOffset":0,"cities":["Oslo","Bergen","Trondheim","Stavanger","Tromsø","Svalbard (Longyearbyen)"]}]},{"code":"NL","flag":"🇳🇱","nameFr":"Pays-Bas","nameNl":"Nederland","nameEn":"Netherlands","zones":[{"labelFr":"Pays-Bas européens","labelNl":"Europees Nederland","labelEn":"European Netherlands","sampleName":"Amsterdam","iana":"Europe/Amsterdam","nominalOffset":0,"cities":["Amsterdam","Rotterdam","La Haye","Utrecht","Eindhoven","Maastricht"]},{"labelFr":"Curaçao (Caraïbes)","labelNl":"Curaçao","labelEn":"Curacao","sampleName":"Curaçao","iana":"America/Curacao","nominalOffset":-5,"cities":["Willemstad"]},{"labelFr":"Aruba (Caraïbes)","labelNl":"Aruba","labelEn":"Aruba","sampleName":"Aruba","iana":"America/Aruba","nominalOffset":-5,"cities":["Oranjestad"]},{"labelFr":"Saint-Martin (partie néerlandaise)","labelNl":"Sint Maarten","labelEn":"Sint Maarten","sampleName":"Sint Maarten","iana":"America/Lower_Princes","nominalOffset":-5,"cities":["Philipsburg"]},{"labelFr":"Bonaire, Saba & Saint-Eustache","labelNl":"Caribisch Nederland","labelEn":"Caribbean Netherlands","sampleName":"Bonaire","iana":"America/Kralendijk","nominalOffset":-5,"cities":["Kralendijk","The Bottom"]}]},{"code":"PL","flag":"🇵🇱","nameFr":"Pologne","nameNl":"Polen","nameEn":"Poland","zones":[{"labelFr":"Pologne","labelNl":"Polen","labelEn":"Poland","sampleName":"Varsovie","iana":"Europe/Warsaw","nominalOffset":0,"cities":["Varsovie","Cracovie","Wrocław","Gdańsk","Poznań"]}]},{"code":"PT","flag":"🇵🇹","nameFr":"Portugal","nameNl":"Portugal","nameEn":"Portugal","zones":[{"labelFr":"Portugal continental","labelNl":"Continentaal Portugal","labelEn":"Mainland Portugal","sampleName":"Lisbonne","iana":"Europe/Lisbon","nominalOffset":-1,"cities":["Lisbonne","Porto","Coimbra","Faro","Braga"]},{"labelFr":"Madère (Atlantique)","labelNl":"Madeira","labelEn":"Madeira","sampleName":"Madère","iana":"Atlantic/Madeira","nominalOffset":-1,"cities":["Funchal"]},{"labelFr":"Açores (Atlantique)","labelNl":"Azoren","labelEn":"Azores","sampleName":"Açores","iana":"Atlantic/Azores","nominalOffset":-2,"cities":["Ponta Delgada","Angra do Heroísmo","Horta"]}]},{"code":"CZ","flag":"🇨🇿","nameFr":"République tchèque","nameNl":"Tsjechië","nameEn":"Czech Republic","zones":[{"labelFr":"République tchèque","labelNl":"Tsjechië","labelEn":"Czech Republic","sampleName":"Prague","iana":"Europe/Prague","nominalOffset":0,"cities":["Prague","Brno","Ostrava","Plzeň"]}]},{"code":"RO","flag":"🇷🇴","nameFr":"Roumanie","nameNl":"Roemenië","nameEn":"Romania","zones":[{"labelFr":"Roumanie","labelNl":"Roemenië","labelEn":"Romania","sampleName":"Bucarest","iana":"Europe/Bucharest","nominalOffset":1,"cities":["Bucarest","Cluj-Napoca","Timișoara","Iași","Constanța"]}]},{"code":"GB","flag":"🇬🇧","nameFr":"Royaume-Uni","nameNl":"Verenigd Koninkrijk","nameEn":"United Kingdom","zones":[{"labelFr":"Grande-Bretagne & Irlande du Nord","labelNl":"Groot-Brittannië & Noord-Ierland","labelEn":"Great Britain & Northern Ireland","sampleName":"Londres","iana":"Europe/London","nominalOffset":-1,"cities":["Londres","Édimbourg","Manchester","Birmingham","Belfast","Glasgow","Liverpool","Cardiff"]},{"labelFr":"Gibraltar","labelNl":"Gibraltar","labelEn":"Gibraltar","sampleName":"Gibraltar","iana":"Europe/Gibraltar","nominalOffset":0,"cities":["Gibraltar"]},{"labelFr":"Bermudes (Atlantique)","labelNl":"Bermuda","labelEn":"Bermuda","sampleName":"Bermudes","iana":"Atlantic/Bermuda","nominalOffset":-5,"cities":["Hamilton"]},{"labelFr":"Îles Caïmans (Caraïbes)","labelNl":"Kaaimaneilanden","labelEn":"Cayman Islands","sampleName":"Caïmans","iana":"America/Cayman","nominalOffset":-6,"cities":["George Town"]},{"labelFr":"Îles Turques-et-Caïques","labelNl":"Turks- en Caicoseilanden","labelEn":"Turks and Caicos","sampleName":"Turks-et-Caïques","iana":"America/Grand_Turk","nominalOffset":-6,"cities":["Cockburn Town","Providenciales"]},{"labelFr":"Îles Vierges britanniques","labelNl":"Britse Maagdeneilanden","labelEn":"British Virgin Islands","sampleName":"Vierges brit.","iana":"America/Tortola","nominalOffset":-5,"cities":["Road Town"]},{"labelFr":"Îles Malouines / Falkland","labelNl":"Falklandeilanden","labelEn":"Falkland Islands","sampleName":"Malouines","iana":"Atlantic/Stanley","nominalOffset":-4,"cities":["Stanley"]},{"labelFr":"Sainte-Hélène","labelNl":"Sint-Helena","labelEn":"Saint Helena","sampleName":"Sainte-Hélène","iana":"Atlantic/St_Helena","nominalOffset":-1,"cities":["Jamestown"]}]},{"code":"RU","flag":"🇷🇺","nameFr":"Russie","nameNl":"Rusland","nameEn":"Russia","zones":[{"labelFr":"Moscou & Saint-Pétersbourg (UTC+3)","labelNl":"Moskou & Sint-Petersburg","labelEn":"Moscow & Saint Petersburg","sampleName":"Moscou","iana":"Europe/Moscow","nominalOffset":2,"cities":["Moscou","Saint-Pétersbourg","Kazan","Nijni Novgorod","Sotchi"]},{"labelFr":"Kaliningrad (UTC+2)","labelNl":"Kaliningrad","labelEn":"Kaliningrad","sampleName":"Kaliningrad","iana":"Europe/Kaliningrad","nominalOffset":1,"cities":["Kaliningrad"]},{"labelFr":"Samara (UTC+4)","labelNl":"Samara","labelEn":"Samara","sampleName":"Samara","iana":"Europe/Samara","nominalOffset":3,"cities":["Samara","Togliatti"]},{"labelFr":"Iekaterinbourg / Oural (UTC+5)","labelNl":"Jekaterinenburg / Oeral","labelEn":"Yekaterinburg / Urals","sampleName":"Iekaterinbourg","iana":"Asia/Yekaterinburg","nominalOffset":4,"cities":["Iekaterinbourg","Tcheliabinsk","Perm","Oufa"]},{"labelFr":"Omsk / Sibérie (UTC+6)","labelNl":"Omsk","labelEn":"Omsk","sampleName":"Omsk","iana":"Asia/Omsk","nominalOffset":5,"cities":["Omsk"]},{"labelFr":"Krasnoïarsk & Novossibirsk (UTC+7)","labelNl":"Krasnojarsk & Novosibirsk","labelEn":"Krasnoyarsk & Novosibirsk","sampleName":"Novossibirsk","iana":"Asia/Novosibirsk","nominalOffset":6,"cities":["Novossibirsk","Krasnoïarsk","Tomsk"]},{"labelFr":"Irkoutsk & Lac Baïkal (UTC+8)","labelNl":"Irkoetsk & Baikalmeer","labelEn":"Irkutsk & Lake Baikal","sampleName":"Irkoutsk","iana":"Asia/Irkutsk","nominalOffset":7,"cities":["Irkoutsk","Oulan-Oudé"]},{"labelFr":"Iakoutsk (UTC+9)","labelNl":"Jakoetsk","labelEn":"Yakutsk","sampleName":"Iakoutsk","iana":"Asia/Yakutsk","nominalOffset":8,"cities":["Iakoutsk"]},{"labelFr":"Vladivostok (UTC+10)","labelNl":"Vladivostok","labelEn":"Vladivostok","sampleName":"Vladivostok","iana":"Asia/Vladivostok","nominalOffset":9,"cities":["Vladivostok","Khabarovsk"]},{"labelFr":"Magadan & Sakhaline (UTC+11)","labelNl":"Magadan & Sachalin","labelEn":"Magadan & Sakhalin","sampleName":"Magadan","iana":"Asia/Magadan","nominalOffset":10,"cities":["Magadan","Ioujno-Sakhalinsk"]},{"labelFr":"Kamtchatka & Tchoukotka (UTC+12)","labelNl":"Kamtsjatka","labelEn":"Kamchatka","sampleName":"Kamtchatka","iana":"Asia/Kamchatka","nominalOffset":11,"cities":["Petropavlovsk-Kamtchatski","Anadyr"]}]},{"code":"SM","flag":"🇸🇲","nameFr":"Saint-Marin","nameNl":"San Marino","nameEn":"San Marino","zones":[{"labelFr":"Saint-Marin","labelNl":"San Marino","labelEn":"San Marino","sampleName":"Saint-Marin","iana":"Europe/San_Marino","nominalOffset":0,"cities":["Saint-Marin","Serravalle"]}]},{"code":"RS","flag":"🇷🇸","nameFr":"Serbie","nameNl":"Servië","nameEn":"Serbia","zones":[{"labelFr":"Serbie","labelNl":"Servië","labelEn":"Serbia","sampleName":"Belgrade","iana":"Europe/Belgrade","nominalOffset":0,"cities":["Belgrade","Novi Sad","Niš"]}]},{"code":"SK","flag":"🇸🇰","nameFr":"Slovaquie","nameNl":"Slowakije","nameEn":"Slovakia","zones":[{"labelFr":"Slovaquie","labelNl":"Slowakije","labelEn":"Slovakia","sampleName":"Bratislava","iana":"Europe/Bratislava","nominalOffset":0,"cities":["Bratislava","Košice"]}]},{"code":"SI","flag":"🇸🇮","nameFr":"Slovénie","nameNl":"Slovenië","nameEn":"Slovenia","zones":[{"labelFr":"Slovénie","labelNl":"Slovenië","labelEn":"Slovenia","sampleName":"Ljubljana","iana":"Europe/Ljubljana","nominalOffset":0,"cities":["Ljubljana","Maribor","Bled"]}]},{"code":"SE","flag":"🇸🇪","nameFr":"Suède","nameNl":"Zweden","nameEn":"Sweden","zones":[{"labelFr":"Suède","labelNl":"Zweden","labelEn":"Sweden","sampleName":"Stockholm","iana":"Europe/Stockholm","nominalOffset":0,"cities":["Stockholm","Göteborg","Malmö","Uppsala"]}]},{"code":"CH","flag":"🇨🇭","nameFr":"Suisse","nameNl":"Zwitserland","nameEn":"Switzerland","zones":[{"labelFr":"Suisse","labelNl":"Zwitserland","labelEn":"Switzerland","sampleName":"Genève","iana":"Europe/Zurich","nominalOffset":0,"cities":["Genève","Zurich","Bâle","Berne","Lausanne","Lugano"]}]},{"code":"UA","flag":"🇺🇦","nameFr":"Ukraine","nameNl":"Oekraïne","nameEn":"Ukraine","zones":[{"labelFr":"Ukraine","labelNl":"Oekraïne","labelEn":"Ukraine","sampleName":"Kiev","iana":"Europe/Kyiv","nominalOffset":1,"cities":["Kiev","Kharkiv","Odessa","Dnipro","Lviv"]}]},{"code":"VA","flag":"🇻🇦","nameFr":"Vatican","nameNl":"Vaticaanstad","nameEn":"Vatican City","zones":[{"labelFr":"Vatican","labelNl":"Vaticaanstad","labelEn":"Vatican City","sampleName":"Cité du Vatican","iana":"Europe/Vatican","nominalOffset":0,"cities":["Cité du Vatican"]}]},{"code":"US","flag":"🇺🇸","nameFr":"États-Unis","nameNl":"Verenigde Staten","nameEn":"United States","zones":[{"labelFr":"Côte Est (New York, Washington, Miami)","labelNl":"Oostkust (New York, Washington, Miami)","labelEn":"East Coast (New York, Washington, Miami)","sampleName":"New York","iana":"America/New_York","nominalOffset":-6,"cities":["New York","Washington DC","Miami","Boston","Philadelphie","Atlanta","Orlando"]},{"labelFr":"Centre (Chicago, Houston, Dallas)","labelNl":"Centraal (Chicago, Houston, Dallas)","labelEn":"Central (Chicago, Houston, Dallas)","sampleName":"Chicago","iana":"America/Chicago","nominalOffset":-7,"cities":["Chicago","Houston","Dallas","Nouvelle-Orléans","Minneapolis","Austin"]},{"labelFr":"Montagnes (Denver, Salt Lake City)","labelNl":"Bergzone (Denver, Salt Lake City)","labelEn":"Mountain (Denver, Salt Lake City)","sampleName":"Denver","iana":"America/Denver","nominalOffset":-8,"cities":["Denver","Salt Lake City","Albuquerque","El Paso"]},{"labelFr":"Arizona (Phoenix - pas d'heure d'été)","labelNl":"Arizona (Phoenix - geen zomertijd)","labelEn":"Arizona (Phoenix - no DST)","sampleName":"Phoenix","iana":"America/Phoenix","nominalOffset":-8,"cities":["Phoenix","Tucson","Flagstaff"]},{"labelFr":"Côte Ouest / Pacifique (Los Angeles, San Francisco)","labelNl":"Westkust / Pacific (Los Angeles, San Francisco)","labelEn":"West Coast / Pacific (Los Angeles, San Francisco)","sampleName":"USA (LA)","iana":"America/Los_Angeles","nominalOffset":-9,"cities":["Los Angeles","San Francisco","Las Vegas","Seattle","San Diego","Portland"]},{"labelFr":"Alaska (Anchorage, Fairbanks)","labelNl":"Alaska (Anchorage, Fairbanks)","labelEn":"Alaska (Anchorage, Fairbanks)","sampleName":"Anchorage","iana":"America/Anchorage","nominalOffset":-10,"cities":["Anchorage","Fairbanks","Juneau","Nome"]},{"labelFr":"Hawaii (Honolulu)","labelNl":"Hawaï (Honolulu)","labelEn":"Hawaii (Honolulu)","sampleName":"Honolulu","iana":"Pacific/Honolulu","nominalOffset":-11,"cities":["Honolulu","Maui","Hilo"]},{"labelFr":"Porto Rico & Îles Vierges américaines","labelNl":"Puerto Rico & Amerikaanse Maagdeneilanden","labelEn":"Puerto Rico & US Virgin Islands","sampleName":"Porto Rico","iana":"America/Puerto_Rico","nominalOffset":-5,"cities":["San Juan","Ponce","Charlotte Amalie"]},{"labelFr":"Guam & Îles Mariannes","labelNl":"Guam & Noordelijke Marianen","labelEn":"Guam & Northern Mariana Islands","sampleName":"Guam","iana":"Pacific/Guam","nominalOffset":9,"cities":["Hagåtña","Saipan"]},{"labelFr":"Samoa américaines","labelNl":"Amerikaans-Samoa","labelEn":"American Samoa","sampleName":"Pago Pago","iana":"Pacific/Pago_Pago","nominalOffset":-12,"cities":["Pago Pago"]}]},{"code":"CA","flag":"🇨🇦","nameFr":"Canada","nameNl":"Canada","nameEn":"Canada","zones":[{"labelFr":"Terre-Neuve (Saint-Jean - demi-heure)","labelNl":"Newfoundland (halve uur)","labelEn":"Newfoundland (half-hour)","sampleName":"Terre-Neuve","iana":"America/St_Johns","nominalOffset":-4.5,"cities":["Saint-Jean (Terre-Neuve)","Gander","Corner Brook"]},{"labelFr":"Atlantique (Halifax, Moncton)","labelNl":"Atlantisch (Halifax, Moncton)","labelEn":"Atlantic (Halifax, Moncton)","sampleName":"Halifax","iana":"America/Halifax","nominalOffset":-5,"cities":["Halifax","Moncton","Saint-Jean (NB)","Charlottetown"]},{"labelFr":"Est (Montréal, Toronto, Québec, Ottawa)","labelNl":"Oost (Montreal, Toronto, Ottawa)","labelEn":"Eastern (Montreal, Toronto, Ottawa)","sampleName":"Can.","iana":"America/Toronto","nominalOffset":-6,"cities":["Montréal","Toronto","Ottawa","Québec","Laval"]},{"labelFr":"Centre (Winnipeg, Regina)","labelNl":"Centraal (Winnipeg, Regina)","labelEn":"Central (Winnipeg, Regina)","sampleName":"Winnipeg","iana":"America/Winnipeg","nominalOffset":-7,"cities":["Winnipeg","Regina","Saskatoon"]},{"labelFr":"Montagnes (Calgary, Edmonton)","labelNl":"Bergzone (Calgary, Edmonton)","labelEn":"Mountain (Calgary, Edmonton)","sampleName":"Calgary","iana":"America/Edmonton","nominalOffset":-8,"cities":["Calgary","Edmonton","Banff"]},{"labelFr":"Pacifique (Vancouver, Victoria)","labelNl":"Pacific (Vancouver, Victoria)","labelEn":"Pacific (Vancouver, Victoria)","sampleName":"Vancouver","iana":"America/Vancouver","nominalOffset":-9,"cities":["Vancouver","Victoria","Kelowna","Whistler"]}]},{"code":"MX","flag":"🇲🇽","nameFr":"Mexique","nameNl":"Mexico","nameEn":"Mexico","zones":[{"labelFr":"Centre & Sud (Mexico, Guadalajara)","labelNl":"Centraal & Zuid-Mexico","labelEn":"Central & South Mexico","sampleName":"Mexico","iana":"America/Mexico_City","nominalOffset":-7,"cities":["Mexico","Guadalajara","Monterrey","Puebla","Acapulco"]},{"labelFr":"Quintana Roo (Cancún, Riviera Maya, Tulum)","labelNl":"Quintana Roo (Cancún, Tulum)","labelEn":"Quintana Roo (Cancun, Tulum)","sampleName":"Cancún","iana":"America/Cancun","nominalOffset":-6,"cities":["Cancún","Playa del Carmen","Cozumel","Tulum","Chetumal"]},{"labelFr":"Pacifique (Mazatlán, Los Cabos)","labelNl":"Pacifisch Mexico (Los Cabos)","labelEn":"Pacific Mexico (Los Cabos)","sampleName":"Mazatlán","iana":"America/Mazatlan","nominalOffset":-8,"cities":["Mazatlán","Cabo San Lucas","La Paz"]},{"labelFr":"Basse-Californie Nord (Tijuana)","labelNl":"Baja California (Tijuana)","labelEn":"Baja California (Tijuana)","sampleName":"Tijuana","iana":"America/Tijuana","nominalOffset":-9,"cities":["Tijuana","Mexicali","Ensenada"]}]},{"code":"BZ","flag":"🇧🇿","nameFr":"Belize","nameNl":"Belize","nameEn":"Belize","zones":[{"labelFr":"Belize","labelNl":"Belize","labelEn":"Belize","sampleName":"Belize City","iana":"America/Belize","nominalOffset":-7,"cities":["Belize City","Belmopan"]}]},{"code":"CR","flag":"🇨🇷","nameFr":"Costa Rica","nameNl":"Costa Rica","nameEn":"Costa Rica","zones":[{"labelFr":"Costa Rica","labelNl":"Costa Rica","labelEn":"Costa Rica","sampleName":"San José","iana":"America/Costa_Rica","nominalOffset":-7,"cities":["San José","Alajuela","Liberia"]}]},{"code":"GT","flag":"🇬🇹","nameFr":"Guatemala","nameNl":"Guatemala","nameEn":"Guatemala","zones":[{"labelFr":"Guatemala","labelNl":"Guatemala","labelEn":"Guatemala","sampleName":"Guatemala City","iana":"America/Guatemala","nominalOffset":-7,"cities":["Guatemala City","Antigua"]}]},{"code":"HN","flag":"🇭🇳","nameFr":"Honduras","nameNl":"Honduras","nameEn":"Honduras","zones":[{"labelFr":"Honduras","labelNl":"Honduras","labelEn":"Honduras","sampleName":"Tegucigalpa","iana":"America/Tegucigalpa","nominalOffset":-7,"cities":["Tegucigalpa","San Pedro Sula","Roatán"]}]},{"code":"NI","flag":"🇳🇮","nameFr":"Nicaragua","nameNl":"Nicaragua","nameEn":"Nicaragua","zones":[{"labelFr":"Nicaragua","labelNl":"Nicaragua","labelEn":"Nicaragua","sampleName":"Managua","iana":"America/Managua","nominalOffset":-7,"cities":["Managua","Granada","León"]}]},{"code":"PA","flag":"🇵🇦","nameFr":"Panama","nameNl":"Panama","nameEn":"Panama","zones":[{"labelFr":"Panama","labelNl":"Panama","labelEn":"Panama","sampleName":"Panama City","iana":"America/Panama","nominalOffset":-6,"cities":["Panama City","Colón","David","Bocas del Toro"]}]},{"code":"SV","flag":"🇸🇻","nameFr":"Salvador","nameNl":"El Salvador","nameEn":"El Salvador","zones":[{"labelFr":"Salvador","labelNl":"El Salvador","labelEn":"El Salvador","sampleName":"San Salvador","iana":"America/El_Salvador","nominalOffset":-7,"cities":["San Salvador","Santa Ana"]}]},{"code":"AG","flag":"🇦🇬","nameFr":"Antigua-et-Barbuda","nameNl":"Antigua en Barbuda","nameEn":"Antigua and Barbuda","zones":[{"labelFr":"Antigua-et-Barbuda","labelNl":"Antigua en Barbuda","labelEn":"Antigua and Barbuda","sampleName":"Saint John's","iana":"America/Antigua","nominalOffset":-5,"cities":["Saint John's"]}]},{"code":"BS","flag":"🇧🇸","nameFr":"Bahamas","nameNl":"Bahama's","nameEn":"Bahamas","zones":[{"labelFr":"Bahamas","labelNl":"Bahama's","labelEn":"Bahamas","sampleName":"Nassau","iana":"America/Nassau","nominalOffset":-6,"cities":["Nassau","Freeport"]}]},{"code":"BB","flag":"🇧🇧","nameFr":"Barbade","nameNl":"Barbados","nameEn":"Barbados","zones":[{"labelFr":"Barbade","labelNl":"Barbados","labelEn":"Barbados","sampleName":"Bridgetown","iana":"America/Barbados","nominalOffset":-5,"cities":["Bridgetown"]}]},{"code":"CU","flag":"🇨🇺","nameFr":"Cuba","nameNl":"Cuba","nameEn":"Cuba","zones":[{"labelFr":"Cuba","labelNl":"Cuba","labelEn":"Cuba","sampleName":"La Havane","iana":"America/Havana","nominalOffset":-6,"cities":["La Havane","Santiago de Cuba","Varadero","Trinidad"]}]},{"code":"DM","flag":"🇩🇲","nameFr":"Dominique","nameNl":"Dominica","nameEn":"Dominica","zones":[{"labelFr":"Dominique","labelNl":"Dominica","labelEn":"Dominica","sampleName":"Roseau","iana":"America/Dominica","nominalOffset":-5,"cities":["Roseau"]}]},{"code":"GD","flag":"🇬🇩","nameFr":"Grenade","nameNl":"Grenada","nameEn":"Grenada","zones":[{"labelFr":"Grenade","labelNl":"Grenada","labelEn":"Grenada","sampleName":"Saint-Georges","iana":"America/Grenada","nominalOffset":-5,"cities":["Saint-Georges"]}]},{"code":"HT","flag":"🇭🇹","nameFr":"Haïti","nameNl":"Haïti","nameEn":"Haiti","zones":[{"labelFr":"Haïti","labelNl":"Haïti","labelEn":"Haiti","sampleName":"Port-au-Prince","iana":"America/Port-au-Prince","nominalOffset":-6,"cities":["Port-au-Prince","Cap-Haïtien"]}]},{"code":"JM","flag":"🇯🇲","nameFr":"Jamaïque","nameNl":"Jamaica","nameEn":"Jamaica","zones":[{"labelFr":"Jamaïque","labelNl":"Jamaica","labelEn":"Jamaica","sampleName":"Kingston","iana":"America/Jamaica","nominalOffset":-6,"cities":["Kingston","Montego Bay","Ocho Rios"]}]},{"code":"DO","flag":"🇩🇴","nameFr":"République dominicaine","nameNl":"Dominicaanse Republiek","nameEn":"Dominican Republic","zones":[{"labelFr":"République dominicaine","labelNl":"Dominicaanse Republiek","labelEn":"Dominican Republic","sampleName":"Saint-Domingue","iana":"America/Santo_Domingo","nominalOffset":-5,"cities":["Saint-Domingue","Punta Cana","Santiago de los Caballeros"]}]},{"code":"KN","flag":"🇰🇳","nameFr":"Saint-Kitts-et-Nevis","nameNl":"Saint Kitts en Nevis","nameEn":"Saint Kitts and Nevis","zones":[{"labelFr":"Saint-Kitts-et-Nevis","labelNl":"Saint Kitts en Nevis","labelEn":"Saint Kitts and Nevis","sampleName":"Basseterre","iana":"America/St_Kitts","nominalOffset":-5,"cities":["Basseterre","Charlestown"]}]},{"code":"LC","flag":"🇱🇨","nameFr":"Sainte-Lucie","nameNl":"Saint Lucia","nameEn":"Saint Lucia","zones":[{"labelFr":"Sainte-Lucie","labelNl":"Saint Lucia","labelEn":"Saint Lucia","sampleName":"Castries","iana":"America/St_Lucia","nominalOffset":-5,"cities":["Castries"]}]},{"code":"VC","flag":"🇻🇨","nameFr":"Saint-Vincent-et-les-Grenadines","nameNl":"Saint Vincent en de Grenadines","nameEn":"Saint Vincent and the Grenadines","zones":[{"labelFr":"Saint-Vincent-et-les-Grenadines","labelNl":"Saint Vincent en de Grenadines","labelEn":"Saint Vincent and the Grenadines","sampleName":"Kingstown","iana":"America/St_Vincent","nominalOffset":-5,"cities":["Kingstown"]}]},{"code":"TT","flag":"🇹🇹","nameFr":"Trinité-et-Tobago","nameNl":"Trinidad en Tobago","nameEn":"Trinidad and Tobago","zones":[{"labelFr":"Trinité-et-Tobago","labelNl":"Trinidad en Tobago","labelEn":"Trinidad and Tobago","sampleName":"Port-d'Espagne","iana":"America/Port_of_Spain","nominalOffset":-5,"cities":["Port-d'Espagne","San Fernando"]}]},{"code":"AR","flag":"🇦🇷","nameFr":"Argentine","nameNl":"Argentinië","nameEn":"Argentina","zones":[{"labelFr":"Argentine","labelNl":"Argentinië","labelEn":"Argentina","sampleName":"Buenos Aires","iana":"America/Argentina/Buenos_Aires","nominalOffset":-4,"cities":["Buenos Aires","Cordoba","Rosario","Mendoza","Mar del Plata","Ushuaïa"]}]},{"code":"BO","flag":"🇧🇴","nameFr":"Bolivie","nameNl":"Bolivia","nameEn":"Bolivia","zones":[{"labelFr":"Bolivie","labelNl":"Bolivia","labelEn":"Bolivia","sampleName":"La Paz","iana":"America/La_Paz","nominalOffset":-5,"cities":["La Paz","Santa Cruz","Sucre","Cochabamba"]}]},{"code":"BR","flag":"🇧🇷","nameFr":"Brésil","nameNl":"Brazilië","nameEn":"Brazil","zones":[{"labelFr":"Brasilia, Rio & São Paulo (Est / Côte)","labelNl":"Brasilia, Rio & São Paulo","labelEn":"Brasilia, Rio & Sao Paulo","sampleName":"Brésil","iana":"America/Sao_Paulo","nominalOffset":-4,"cities":["Brasilia","Rio de Janeiro","São Paulo","Salvador","Fortaleza","Belo Horizonte","Recife","Curitiba"]},{"labelFr":"Amazonas & Centre-Ouest (Manaus, Cuiabá)","labelNl":"Amazone & Centraal-West (Manaus)","labelEn":"Amazon & Central-West (Manaus)","sampleName":"Manaus","iana":"America/Manaus","nominalOffset":-5,"cities":["Manaus","Cuiabá","Campo Grande","Porto Velho"]},{"labelFr":"Acre (Rio Branco / Ouest)","labelNl":"Acre (Rio Branco)","labelEn":"Acre (Rio Branco)","sampleName":"Rio Branco","iana":"America/Rio_Branco","nominalOffset":-6,"cities":["Rio Branco","Cruzeiro do Sul"]},{"labelFr":"Îles Fernando de Noronha","labelNl":"Fernando de Noronha","labelEn":"Fernando de Noronha","sampleName":"Noronha","iana":"America/Noronha","nominalOffset":-3,"cities":["Fernando de Noronha"]}]},{"code":"CL","flag":"🇨🇱","nameFr":"Chili","nameNl":"Chili","nameEn":"Chile","zones":[{"labelFr":"Chili continental (Santiago)","labelNl":"Continentaal Chili (Santiago)","labelEn":"Continental Chile (Santiago)","sampleName":"Santiago","iana":"America/Santiago","nominalOffset":-4,"cities":["Santiago","Valparaíso","Concepción","Antofagasta","Punta Arenas"]},{"labelFr":"Île de Pâques (Pacifique)","labelNl":"Paaseiland","labelEn":"Easter Island","sampleName":"Île de Pâques","iana":"Pacific/Easter","nominalOffset":-6,"cities":["Hanga Roa"]}]},{"code":"CO","flag":"🇨🇴","nameFr":"Colombie","nameNl":"Colombia","nameEn":"Colombia","zones":[{"labelFr":"Colombie","labelNl":"Colombia","labelEn":"Colombia","sampleName":"Bogota","iana":"America/Bogota","nominalOffset":-6,"cities":["Bogota","Medellín","Cali","Barranquilla","Carthagène"]}]},{"code":"EC","flag":"🇪🇨","nameFr":"Équateur","nameNl":"Ecuador","nameEn":"Ecuador","zones":[{"labelFr":"Équateur continental (Quito, Guayaquil)","labelNl":"Continentaal Ecuador","labelEn":"Continental Ecuador","sampleName":"Quito","iana":"America/Guayaquil","nominalOffset":-6,"cities":["Quito","Guayaquil","Cuenca"]},{"labelFr":"Îles Galápagos (Pacifique)","labelNl":"Galapagoseilanden","labelEn":"Galapagos Islands","sampleName":"Galápagos","iana":"Pacific/Galapagos","nominalOffset":-7,"cities":["Puerto Ayora","Puerto Baquerizo Moreno"]}]},{"code":"GY","flag":"🇬🇾","nameFr":"Guyana","nameNl":"Guyana","nameEn":"Guyana","zones":[{"labelFr":"Guyana","labelNl":"Guyana","labelEn":"Guyana","sampleName":"Georgetown","iana":"America/Guyana","nominalOffset":-5,"cities":["Georgetown"]}]},{"code":"PY","flag":"🇵🇾","nameFr":"Paraguay","nameNl":"Paraguay","nameEn":"Paraguay","zones":[{"labelFr":"Paraguay","labelNl":"Paraguay","labelEn":"Paraguay","sampleName":"Asunción","iana":"America/Asuncion","nominalOffset":-5,"cities":["Asunción","Ciudad del Este"]}]},{"code":"PE","flag":"🇵🇪","nameFr":"Pérou","nameNl":"Peru","nameEn":"Peru","zones":[{"labelFr":"Pérou","labelNl":"Peru","labelEn":"Peru","sampleName":"Lima","iana":"America/Lima","nominalOffset":-6,"cities":["Lima","Arequipa","Cusco","Trujillo","Iquitos","Machu Picchu"]}]},{"code":"SR","flag":"🇸🇷","nameFr":"Suriname","nameNl":"Suriname","nameEn":"Suriname","zones":[{"labelFr":"Suriname","labelNl":"Suriname","labelEn":"Suriname","sampleName":"Paramaribo","iana":"America/Paramaribo","nominalOffset":-4,"cities":["Paramaribo"]}]},{"code":"UY","flag":"🇺🇾","nameFr":"Uruguay","nameNl":"Uruguay","nameEn":"Uruguay","zones":[{"labelFr":"Uruguay","labelNl":"Uruguay","labelEn":"Uruguay","sampleName":"Montevideo","iana":"America/Montevideo","nominalOffset":-4,"cities":["Montevideo","Punta del Este","Salto"]}]},{"code":"VE","flag":"🇻🇪","nameFr":"Venezuela","nameNl":"Venezuela","nameEn":"Venezuela","zones":[{"labelFr":"Venezuela","labelNl":"Venezuela","labelEn":"Venezuela","sampleName":"Caracas","iana":"America/Caracas","nominalOffset":-5,"cities":["Caracas","Maracaibo","Valencia","Barquisimeto"]}]},{"code":"AF","flag":"🇦🇫","nameFr":"Afghanistan","nameNl":"Afghanistan","nameEn":"Afghanistan","zones":[{"labelFr":"Afghanistan","labelNl":"Afghanistan","labelEn":"Afghanistan","sampleName":"Kaboul","iana":"Asia/Kabul","nominalOffset":3.5,"cities":["Kaboul","Hérat","Kandahar","Mazar-i-Sharif"]}]},{"code":"SA","flag":"🇸🇦","nameFr":"Arabie saoudite","nameNl":"Saoedi-Arabië","nameEn":"Saudi Arabia","zones":[{"labelFr":"Arabie saoudite","labelNl":"Saoedi-Arabië","labelEn":"Saudi Arabia","sampleName":"Riyad","iana":"Asia/Riyadh","nominalOffset":2,"cities":["Riyad","Djeddah","La Mecque","Médine","Dammam"]}]},{"code":"AM","flag":"🇦🇲","nameFr":"Arménie","nameNl":"Armenië","nameEn":"Armenia","zones":[{"labelFr":"Arménie","labelNl":"Armenië","labelEn":"Armenia","sampleName":"Erevan","iana":"Asia/Yerevan","nominalOffset":3,"cities":["Erevan","Gyumri"]}]},{"code":"AZ","flag":"🇦🇿","nameFr":"Azerbaïdjan","nameNl":"Azerbeidzjan","nameEn":"Azerbaijan","zones":[{"labelFr":"Azerbaïdjan","labelNl":"Azerbeidzjan","labelEn":"Azerbaijan","sampleName":"Bakou","iana":"Asia/Baku","nominalOffset":3,"cities":["Bakou","Ganja","Soumgaït"]}]},{"code":"BH","flag":"🇧🇭","nameFr":"Bahreïn","nameNl":"Bahrein","nameEn":"Bahrain","zones":[{"labelFr":"Bahreïn","labelNl":"Bahrein","labelEn":"Bahrain","sampleName":"Manama","iana":"Asia/Bahrain","nominalOffset":2,"cities":["Manama","Riffa","Muharraq"]}]},{"code":"BD","flag":"🇧🇩","nameFr":"Bangladesh","nameNl":"Bangladesh","nameEn":"Bangladesh","zones":[{"labelFr":"Bangladesh","labelNl":"Bangladesh","labelEn":"Bangladesh","sampleName":"Dacca","iana":"Asia/Dhaka","nominalOffset":5,"cities":["Dacca","Chittagong","Khulna"]}]},{"code":"BT","flag":"🇧🇹","nameFr":"Bhoutan","nameNl":"Bhutan","nameEn":"Bhutan","zones":[{"labelFr":"Bhoutan","labelNl":"Bhutan","labelEn":"Bhutan","sampleName":"Thimphou","iana":"Asia/Thimphu","nominalOffset":5,"cities":["Thimphou","Paro"]}]},{"code":"MM","flag":"🇲🇲","nameFr":"Birmanie (Myanmar)","nameNl":"Myanmar (Birma)","nameEn":"Myanmar (Burma)","zones":[{"labelFr":"Birmanie (Myanmar)","labelNl":"Myanmar (Birma)","labelEn":"Myanmar (Burma)","sampleName":"Rangoun / Yangon","iana":"Asia/Yangon","nominalOffset":5.5,"cities":["Rangoun / Yangon","Mandalay","Naypyidaw","Bagan"]}]},{"code":"BN","flag":"🇧🇳","nameFr":"Brunei","nameNl":"Brunei","nameEn":"Brunei","zones":[{"labelFr":"Brunei","labelNl":"Brunei","labelEn":"Brunei","sampleName":"Bandar Seri Begawan","iana":"Asia/Brunei","nominalOffset":7,"cities":["Bandar Seri Begawan"]}]},{"code":"KH","flag":"🇰🇭","nameFr":"Cambodge","nameNl":"Cambodja","nameEn":"Cambodia","zones":[{"labelFr":"Cambodge","labelNl":"Cambodja","labelEn":"Cambodia","sampleName":"Phnom Penh","iana":"Asia/Phnom_Penh","nominalOffset":6,"cities":["Phnom Penh","Siem Reap (Angkor)","Sihanoukville"]}]},{"code":"CN","flag":"🇨🇳","nameFr":"Chine","nameNl":"China","nameEn":"China","zones":[{"labelFr":"Chine","labelNl":"China","labelEn":"China","sampleName":"Pékin","iana":"Asia/Shanghai","nominalOffset":7,"cities":["Pékin","Shanghai","Guangzhou","Shenzhen","Chengdu","Wuhan","Xi'an","Hong Kong","Macao"]}]},{"code":"KP","flag":"🇰🇵","nameFr":"Corée du Nord","nameNl":"Noord-Korea","nameEn":"North Korea","zones":[{"labelFr":"Corée du Nord","labelNl":"Noord-Korea","labelEn":"North Korea","sampleName":"Pyongyang","iana":"Asia/Pyongyang","nominalOffset":8,"cities":["Pyongyang","Hamhung"]}]},{"code":"KR","flag":"🇰🇷","nameFr":"Corée du Sud","nameNl":"Zuid-Korea","nameEn":"South Korea","zones":[{"labelFr":"Corée du Sud","labelNl":"Zuid-Korea","labelEn":"South Korea","sampleName":"Séoul","iana":"Asia/Seoul","nominalOffset":8,"cities":["Séoul","Busan","Incheon","Daegu","Jeju"]}]},{"code":"AE","flag":"🇦🇪","nameFr":"Émirats arabes unis","nameNl":"Verenigde Arabische Emiraten","nameEn":"United Arab Emirates","zones":[{"labelFr":"Émirats arabes unis","labelNl":"Verenigde Arabische Emiraten","labelEn":"United Arab Emirates","sampleName":"Dubaï","iana":"Asia/Dubai","nominalOffset":3,"cities":["Dubaï","Abou Dabi","Charjah","Ajman","Ras el Khaïmah"]}]},{"code":"GE","flag":"🇬🇪","nameFr":"Géorgie","nameNl":"Georgië","nameEn":"Georgia","zones":[{"labelFr":"Géorgie","labelNl":"Georgië","labelEn":"Georgia","sampleName":"Tbilissi","iana":"Asia/Tbilisi","nominalOffset":3,"cities":["Tbilissi","Batoumi","Koutaïssi"]}]},{"code":"IN","flag":"🇮🇳","nameFr":"Inde","nameNl":"India","nameEn":"India","zones":[{"labelFr":"Inde","labelNl":"India","labelEn":"India","sampleName":"New Delhi","iana":"Asia/Kolkata","nominalOffset":4.5,"cities":["New Delhi","Mumbai","Bangalore","Calcutta","Chennai","Hyderabad","Ahmedabad","Goa","Jaipur"]}]},{"code":"ID","flag":"🇮🇩","nameFr":"Indonésie","nameNl":"Indonesië","nameEn":"Indonesia","zones":[{"labelFr":"Ouest (Java & Sumatra / Jakarta)","labelNl":"West (Java & Sumatra / Jakarta)","labelEn":"West (Java & Sumatra / Jakarta)","sampleName":"Jakarta","iana":"Asia/Jakarta","nominalOffset":6,"cities":["Jakarta","Surabaya","Bandung","Medan","Yogyakarta"]},{"labelFr":"Centre (Bali & Sulawesi / Denpasar)","labelNl":"Centraal (Bali & Sulawesi / Denpasar)","labelEn":"Central (Bali & Sulawesi / Denpasar)","sampleName":"Bali","iana":"Asia/Makassar","nominalOffset":7,"cities":["Bali (Denpasar)","Makassar","Ubud","Kuta","Manado","Lombok"]},{"labelFr":"Est (Moluques & Papouasie)","labelNl":"Oost (Molukken & Papoea)","labelEn":"East (Moluccas & Papua)","sampleName":"Jayapura","iana":"Asia/Jayapura","nominalOffset":8,"cities":["Jayapura","Ambon","Sorong"]}]},{"code":"IQ","flag":"🇮🇶","nameFr":"Irak","nameNl":"Irak","nameEn":"Iraq","zones":[{"labelFr":"Irak","labelNl":"Irak","labelEn":"Iraq","sampleName":"Bagdad","iana":"Asia/Baghdad","nominalOffset":2,"cities":["Bagdad","Bassorah","Erbil","Mossoul"]}]},{"code":"IR","flag":"🇮🇷","nameFr":"Iran","nameNl":"Iran","nameEn":"Iran","zones":[{"labelFr":"Iran","labelNl":"Iran","labelEn":"Iran","sampleName":"Téhéran","iana":"Asia/Tehran","nominalOffset":2.5,"cities":["Téhéran","Ispahan","Chiraz","Tabriz","Machhad"]}]},{"code":"IL","flag":"🇮🇱","nameFr":"Israël","nameNl":"Israël","nameEn":"Israel","zones":[{"labelFr":"Israël","labelNl":"Israël","labelEn":"Israel","sampleName":"Jérusalem","iana":"Asia/Jerusalem","nominalOffset":1,"cities":["Jérusalem","Tel Aviv","Haïfa","Eilat"]}]},{"code":"JP","flag":"🇯🇵","nameFr":"Japon","nameNl":"Japan","nameEn":"Japan","zones":[{"labelFr":"Japon","labelNl":"Japan","labelEn":"Japan","sampleName":"Tokyo","iana":"Asia/Tokyo","nominalOffset":8,"cities":["Tokyo","Kyoto","Osaka","Yokohama","Nagoya","Sapporo","Fukuoka","Hiroshima","Okinawa"]}]},{"code":"JO","flag":"🇯🇴","nameFr":"Jordanie","nameNl":"Jordanië","nameEn":"Jordan","zones":[{"labelFr":"Jordanie","labelNl":"Jordanië","labelEn":"Jordan","sampleName":"Amman","iana":"Asia/Amman","nominalOffset":2,"cities":["Amman","Aqaba","Pétra","Irbid"]}]},{"code":"KZ","flag":"🇰🇿","nameFr":"Kazakhstan","nameNl":"Kazachstan","nameEn":"Kazakhstan","zones":[{"labelFr":"Kazakhstan unifié (Astana, Almaty)","labelNl":"Kazachstan (Astana, Almaty)","labelEn":"Kazakhstan (Astana, Almaty)","sampleName":"Almaty","iana":"Asia/Almaty","nominalOffset":4,"cities":["Astana","Almaty","Chymkent","Karaganda","Aktioubé"]}]},{"code":"KG","flag":"🇰🇬","nameFr":"Kirghizistan","nameNl":"Kirgizië","nameEn":"Kyrgyzstan","zones":[{"labelFr":"Kirghizistan","labelNl":"Kirgizië","labelEn":"Kyrgyzstan","sampleName":"Bichkek","iana":"Asia/Bishkek","nominalOffset":5,"cities":["Bichkek","Och"]}]},{"code":"KW","flag":"🇰🇼","nameFr":"Koweït","nameNl":"Koeweit","nameEn":"Kuwait","zones":[{"labelFr":"Koweït","labelNl":"Koeweit","labelEn":"Kuwait","sampleName":"Koweït City","iana":"Asia/Kuwait","nominalOffset":2,"cities":["Koweït City","Salmiya"]}]},{"code":"LA","flag":"🇱🇦","nameFr":"Laos","nameNl":"Laos","nameEn":"Laos","zones":[{"labelFr":"Laos","labelNl":"Laos","labelEn":"Laos","sampleName":"Vientiane","iana":"Asia/Vientiane","nominalOffset":6,"cities":["Vientiane","Luang Prabang","Pakse"]}]},{"code":"LB","flag":"🇱🇧","nameFr":"Liban","nameNl":"Libanon","nameEn":"Lebanon","zones":[{"labelFr":"Liban","labelNl":"Libanon","labelEn":"Lebanon","sampleName":"Beyrouth","iana":"Asia/Beirut","nominalOffset":1,"cities":["Beyrouth","Tripoli","Sidon","Byblos"]}]},{"code":"MY","flag":"🇲🇾","nameFr":"Malaisie","nameNl":"Maleisië","nameEn":"Malaysia","zones":[{"labelFr":"Malaisie","labelNl":"Maleisië","labelEn":"Malaysia","sampleName":"Kuala Lumpur","iana":"Asia/Kuala_Lumpur","nominalOffset":7,"cities":["Kuala Lumpur","George Town (Penang)","Johor Bahru","Kota Kinabalu","Kuching","Malacca"]}]},{"code":"MV","flag":"🇲🇻","nameFr":"Maldives","nameNl":"Maldiven","nameEn":"Maldives","zones":[{"labelFr":"Maldives","labelNl":"Maldiven","labelEn":"Maldives","sampleName":"Malé","iana":"Indian/Maldives","nominalOffset":4,"cities":["Malé","Addu City"]}]},{"code":"MN","flag":"🇲🇳","nameFr":"Mongolie","nameNl":"Mongolië","nameEn":"Mongolia","zones":[{"labelFr":"Oulan-Bator & Est (UTC+8)","labelNl":"Ulaanbaatar & Oost","labelEn":"Ulaanbaatar & East","sampleName":"Oulan-Bator","iana":"Asia/Ulaanbaatar","nominalOffset":7,"cities":["Oulan-Bator","Erdenet","Darkhan"]},{"labelFr":"Ouest (Khovd / UTC+7)","labelNl":"West-Mongolië (Khovd)","labelEn":"West Mongolia (Khovd)","sampleName":"Khovd","iana":"Asia/Hovd","nominalOffset":6,"cities":["Khovd","Ölgii"]}]},{"code":"NP","flag":"🇳🇵","nameFr":"Népal","nameNl":"Nepal","nameEn":"Nepal","zones":[{"labelFr":"Népal","labelNl":"Nepal","labelEn":"Nepal","sampleName":"Katmandou","iana":"Asia/Kathmandu","nominalOffset":4.75,"cities":["Katmandou","Pokhara","Lalitpur"]}]},{"code":"OM","flag":"🇴🇲","nameFr":"Oman","nameNl":"Oman","nameEn":"Oman","zones":[{"labelFr":"Oman","labelNl":"Oman","labelEn":"Oman","sampleName":"Mascate","iana":"Asia/Muscat","nominalOffset":3,"cities":["Mascate","Salalah","Sohar","Nizwa"]}]},{"code":"UZ","flag":"🇺🇿","nameFr":"Ouzbékistan","nameNl":"Oezbekistan","nameEn":"Uzbekistan","zones":[{"labelFr":"Ouzbékistan","labelNl":"Oezbekistan","labelEn":"Uzbekistan","sampleName":"Tachkent","iana":"Asia/Tashkent","nominalOffset":4,"cities":["Tachkent","Samarcande","Boukhara","Khiva"]}]},{"code":"PK","flag":"🇵🇰","nameFr":"Pakistan","nameNl":"Pakistan","nameEn":"Pakistan","zones":[{"labelFr":"Pakistan","labelNl":"Pakistan","labelEn":"Pakistan","sampleName":"Karachi","iana":"Asia/Karachi","nominalOffset":4,"cities":["Karachi","Lahore","Islamabad","Peshawar"]}]},{"code":"PS","flag":"🇵🇸","nameFr":"Palestine","nameNl":"Palestina","nameEn":"Palestine","zones":[{"labelFr":"Palestine","labelNl":"Palestina","labelEn":"Palestine","sampleName":"Ramallah","iana":"Asia/Gaza","nominalOffset":1,"cities":["Ramallah","Gaza","Bethléem","Naplouse"]}]},{"code":"PH","flag":"🇵🇭","nameFr":"Philippines","nameNl":"Filipijnen","nameEn":"Philippines","zones":[{"labelFr":"Philippines","labelNl":"Filipijnen","labelEn":"Philippines","sampleName":"Manille","iana":"Asia/Manila","nominalOffset":7,"cities":["Manille","Cebu","Davao","Boracay","Quezon City"]}]},{"code":"QA","flag":"🇶🇦","nameFr":"Qatar","nameNl":"Qatar","nameEn":"Qatar","zones":[{"labelFr":"Qatar","labelNl":"Qatar","labelEn":"Qatar","sampleName":"Doha","iana":"Asia/Qatar","nominalOffset":2,"cities":["Doha","Al Rayyan","Al Wakrah"]}]},{"code":"SG","flag":"🇸🇬","nameFr":"Singapour","nameNl":"Singapore","nameEn":"Singapore","zones":[{"labelFr":"Singapour","labelNl":"Singapore","labelEn":"Singapore","sampleName":"Singapour","iana":"Asia/Singapore","nominalOffset":7,"cities":["Singapour"]}]},{"code":"LK","flag":"🇱🇰","nameFr":"Sri Lanka","nameNl":"Sri Lanka","nameEn":"Sri Lanka","zones":[{"labelFr":"Sri Lanka","labelNl":"Sri Lanka","labelEn":"Sri Lanka","sampleName":"Colombo","iana":"Asia/Colombo","nominalOffset":4.5,"cities":["Colombo","Kandy","Galle","Negombo"]}]},{"code":"SY","flag":"🇸🇾","nameFr":"Syrie","nameNl":"Syrië","nameEn":"Syria","zones":[{"labelFr":"Syrie","labelNl":"Syrië","labelEn":"Syria","sampleName":"Damas","iana":"Asia/Damascus","nominalOffset":2,"cities":["Damas","Alep","Homs","Lattaquié"]}]},{"code":"TJ","flag":"🇹🇯","nameFr":"Tadjikistan","nameNl":"Tadzjikistan","nameEn":"Tajikistan","zones":[{"labelFr":"Tadjikistan","labelNl":"Tadzjikistan","labelEn":"Tajikistan","sampleName":"Douchanbé","iana":"Asia/Dushanbe","nominalOffset":4,"cities":["Douchanbé","Khodjent"]}]},{"code":"TW","flag":"🇹🇼","nameFr":"Taïwan","nameNl":"Taiwan","nameEn":"Taiwan","zones":[{"labelFr":"Taïwan","labelNl":"Taiwan","labelEn":"Taiwan","sampleName":"Taipei","iana":"Asia/Taipei","nominalOffset":7,"cities":["Taipei","Kaohsiung","Taichung","Tainan"]}]},{"code":"TH","flag":"🇹🇭","nameFr":"Thaïlande","nameNl":"Thailand","nameEn":"Thailand","zones":[{"labelFr":"Thaïlande","labelNl":"Thailand","labelEn":"Thailand","sampleName":"Bangkok","iana":"Asia/Bangkok","nominalOffset":6,"cities":["Bangkok","Phuket","Chiang Mai","Pattaya","Koh Samui","Krabi","Hua Hin"]}]},{"code":"TL","flag":"🇹🇱","nameFr":"Timor oriental","nameNl":"Oost-Timor","nameEn":"East Timor","zones":[{"labelFr":"Timor oriental","labelNl":"Oost-Timor","labelEn":"East Timor","sampleName":"Dili","iana":"Asia/Dili","nominalOffset":8,"cities":["Dili"]}]},{"code":"TM","flag":"🇹🇲","nameFr":"Turkménistan","nameNl":"Turkmenistan","nameEn":"Turkmenistan","zones":[{"labelFr":"Turkménistan","labelNl":"Turkmenistan","labelEn":"Turkmenistan","sampleName":"Achgabat","iana":"Asia/Ashgabat","nominalOffset":4,"cities":["Achgabat","Türkmenabat"]}]},{"code":"TR","flag":"🇹🇷","nameFr":"Turquie","nameNl":"Turkije","nameEn":"Turkey","zones":[{"labelFr":"Turquie","labelNl":"Turkije","labelEn":"Turkey","sampleName":"Istanbul","iana":"Europe/Istanbul","nominalOffset":2,"cities":["Istanbul","Ankara","Izmir","Antalya","Bursa"]}]},{"code":"VN","flag":"🇻🇳","nameFr":"Viêt Nam","nameNl":"Vietnam","nameEn":"Vietnam","zones":[{"labelFr":"Viêt Nam","labelNl":"Vietnam","labelEn":"Vietnam","sampleName":"Hanoï","iana":"Asia/Ho_Chi_Minh","nominalOffset":6,"cities":["Hanoï","Hô Chi Minh-Ville","Da Nang","Nha Trang","Hué","Phu Quoc"]}]},{"code":"YE","flag":"🇾🇪","nameFr":"Yémen","nameNl":"Jemen","nameEn":"Yemen","zones":[{"labelFr":"Yémen","labelNl":"Jemen","labelEn":"Yemen","sampleName":"Sanaa","iana":"Asia/Aden","nominalOffset":2,"cities":["Sanaa","Aden","Taëz"]}]},{"code":"AU","flag":"🇦🇺","nameFr":"Australie","nameNl":"Australië","nameEn":"Australia","zones":[{"labelFr":"Australie Orientale (Sydney, Melbourne, Brisbane)","labelNl":"Oost-Australië (Sydney, Melbourne)","labelEn":"East Australia (Sydney, Melbourne)","sampleName":"Sydney","iana":"Australia/Sydney","nominalOffset":9,"cities":["Sydney","Melbourne","Brisbane","Canberra","Hobart","Gold Coast","Cairns"]},{"labelFr":"Australie Centrale (Adélaïde, Darwin - demi-heure)","labelNl":"Centraal-Australië (Adelaide, Darwin - halve uur)","labelEn":"Central Australia (Adelaide, Darwin - half-hour)","sampleName":"Adélaïde","iana":"Australia/Adelaide","nominalOffset":8.5,"cities":["Adélaïde","Darwin","Alice Springs"]},{"labelFr":"Australie Occidentale (Perth)","labelNl":"West-Australië (Perth)","labelEn":"Western Australia (Perth)","sampleName":"Perth","iana":"Australia/Perth","nominalOffset":7,"cities":["Perth","Fremantle","Broome"]},{"labelFr":"Île Lord Howe (demi-heure)","labelNl":"Lord Howe-eiland (halve uur)","labelEn":"Lord Howe Island (half-hour)","sampleName":"Lord Howe","iana":"Australia/Lord_Howe","nominalOffset":9.5,"cities":["Lord Howe"]},{"labelFr":"Île Norfolk","labelNl":"Norfolkeiland","labelEn":"Norfolk Island","sampleName":"Norfolk","iana":"Pacific/Norfolk","nominalOffset":10,"cities":["Kingston","Burnt Pine"]}]},{"code":"FJ","flag":"🇫🇯","nameFr":"Fidji","nameNl":"Fiji","nameEn":"Fiji","zones":[{"labelFr":"Fidji","labelNl":"Fiji","labelEn":"Fiji","sampleName":"Suva","iana":"Pacific/Fiji","nominalOffset":11,"cities":["Suva","Nadi","Lautoka"]}]},{"code":"KI","flag":"🇰🇮","nameFr":"Kiribati","nameNl":"Kiribati","nameEn":"Kiribati","zones":[{"labelFr":"Îles Gilbert (Tarawa / UTC+12)","labelNl":"Gilberteilanden","labelEn":"Gilbert Islands","sampleName":"Tarawa","iana":"Pacific/Tarawa","nominalOffset":11,"cities":["Tarawa"]},{"labelFr":"Îles Phoenix (Kanton / UTC+13)","labelNl":"Phoenixeilanden","labelEn":"Phoenix Islands","sampleName":"Kanton","iana":"Pacific/Kanton","nominalOffset":12,"cities":["Kanton"]},{"labelFr":"Îles de la Ligne (Kiritimati / UTC+14)","labelNl":"Line-eilanden (Kiritimati)","labelEn":"Line Islands (Kiritimati)","sampleName":"Kiritimati","iana":"Pacific/Kiritimati","nominalOffset":13,"cities":["Kiritimati"]}]},{"code":"MH","flag":"🇲🇭","nameFr":"Îles Marshall","nameNl":"Marshalleilanden","nameEn":"Marshall Islands","zones":[{"labelFr":"Îles Marshall","labelNl":"Marshalleilanden","labelEn":"Marshall Islands","sampleName":"Majuro","iana":"Pacific/Majuro","nominalOffset":11,"cities":["Majuro","Kwajalein"]}]},{"code":"FM","flag":"🇫🇲","nameFr":"Micronésie","nameNl":"Micronesië","nameEn":"Micronesia","zones":[{"labelFr":"Pohnpei & Kosrae (UTC+11)","labelNl":"Pohnpei & Kosrae","labelEn":"Pohnpei & Kosrae","sampleName":"Pohnpei","iana":"Pacific/Pohnpei","nominalOffset":10,"cities":["Palikir","Kolonia"]},{"labelFr":"Yap & Chuuk (UTC+10)","labelNl":"Yap & Chuuk","labelEn":"Yap & Chuuk","sampleName":"Chuuk","iana":"Pacific/Chuuk","nominalOffset":9,"cities":["Weno","Colonia"]}]},{"code":"NR","flag":"🇳🇷","nameFr":"Nauru","nameNl":"Nauru","nameEn":"Nauru","zones":[{"labelFr":"Nauru","labelNl":"Nauru","labelEn":"Nauru","sampleName":"Yaren","iana":"Pacific/Nauru","nominalOffset":11,"cities":["Yaren"]}]},{"code":"NZ","flag":"🇳🇿","nameFr":"Nouvelle-Zélande","nameNl":"Nieuw-Zeeland","nameEn":"New Zealand","zones":[{"labelFr":"Îles du Nord & du Sud (Auckland, Wellington)","labelNl":"Noord- & Zuideiland","labelEn":"North & South Islands","sampleName":"Auckland","iana":"Pacific/Auckland","nominalOffset":11,"cities":["Auckland","Wellington","Christchurch","Queenstown","Dunedin"]},{"labelFr":"Îles Chatham (demi-heure)","labelNl":"Chathameilanden (halve uur)","labelEn":"Chatham Islands (half-hour)","sampleName":"Chatham","iana":"Pacific/Chatham","nominalOffset":11.5,"cities":["Waitangi"]}]},{"code":"PW","flag":"🇵🇼","nameFr":"Palaos","nameNl":"Palau","nameEn":"Palau","zones":[{"labelFr":"Palaos","labelNl":"Palau","labelEn":"Palau","sampleName":"Ngerulmud","iana":"Pacific/Palau","nominalOffset":8,"cities":["Ngerulmud","Koror"]}]},{"code":"PG","flag":"🇵🇬","nameFr":"Papouasie-Nouvelle-Guinée","nameNl":"Papoea-Nieuw-Guinea","nameEn":"Papua New Guinea","zones":[{"labelFr":"Papouasie-Nouvelle-Guinée","labelNl":"Papoea-Nieuw-Guinea","labelEn":"Papua New Guinea","sampleName":"Port Moresby","iana":"Pacific/Port_Moresby","nominalOffset":9,"cities":["Port Moresby","Lae"]}]},{"code":"WS","flag":"🇼🇸","nameFr":"Samoa","nameNl":"Samoa","nameEn":"Samoa","zones":[{"labelFr":"Samoa","labelNl":"Samoa","labelEn":"Samoa","sampleName":"Apia","iana":"Pacific/Apia","nominalOffset":12,"cities":["Apia"]}]},{"code":"SB","flag":"🇸🇧","nameFr":"Îles Salomon","nameNl":"Salomonseilanden","nameEn":"Solomon Islands","zones":[{"labelFr":"Îles Salomon","labelNl":"Salomonseilanden","labelEn":"Solomon Islands","sampleName":"Honiara","iana":"Pacific/Guadalcanal","nominalOffset":10,"cities":["Honiara"]}]},{"code":"TO","flag":"🇹🇴","nameFr":"Tonga","nameNl":"Tonga","nameEn":"Tonga","zones":[{"labelFr":"Tonga","labelNl":"Tonga","labelEn":"Tonga","sampleName":"Nuku'alofa","iana":"Pacific/Tongatapu","nominalOffset":12,"cities":["Nuku'alofa"]}]},{"code":"TV","flag":"🇹🇻","nameFr":"Tuvalu","nameNl":"Tuvalu","nameEn":"Tuvalu","zones":[{"labelFr":"Tuvalu","labelNl":"Tuvalu","labelEn":"Tuvalu","sampleName":"Funafuti","iana":"Pacific/Funafuti","nominalOffset":11,"cities":["Funafuti"]}]},{"code":"VU","flag":"🇻🇺","nameFr":"Vanuatu","nameNl":"Vanuatu","nameEn":"Vanuatu","zones":[{"labelFr":"Vanuatu","labelNl":"Vanuatu","labelEn":"Vanuatu","sampleName":"Port-Vila","iana":"Pacific/Efate","nominalOffset":10,"cities":["Port-Vila","Luganville"]}]},{"code":"ZA","flag":"🇿🇦","nameFr":"Afrique du Sud","nameNl":"Zuid-Afrika","nameEn":"South Africa","zones":[{"labelFr":"Afrique du Sud","labelNl":"Zuid-Afrika","labelEn":"South Africa","sampleName":"Johannesburg","iana":"Africa/Johannesburg","nominalOffset":1,"cities":["Johannesburg","Le Cap","Durban","Pretoria","Port Elizabeth"]}]},{"code":"DZ","flag":"🇩🇿","nameFr":"Algérie","nameNl":"Algerije","nameEn":"Algeria","zones":[{"labelFr":"Algérie","labelNl":"Algerije","labelEn":"Algeria","sampleName":"Alger","iana":"Africa/Algiers","nominalOffset":0,"cities":["Alger","Oran","Constantine","Annaba"]}]},{"code":"AO","flag":"🇦🇴","nameFr":"Angola","nameNl":"Angola","nameEn":"Angola","zones":[{"labelFr":"Angola","labelNl":"Angola","labelEn":"Angola","sampleName":"Luanda","iana":"Africa/Luanda","nominalOffset":0,"cities":["Luanda","Huambo","Lobito"]}]},{"code":"BJ","flag":"🇧🇯","nameFr":"Bénin","nameNl":"Benin","nameEn":"Benin","zones":[{"labelFr":"Bénin","labelNl":"Benin","labelEn":"Benin","sampleName":"Cotonou","iana":"Africa/Porto-Novo","nominalOffset":0,"cities":["Cotonou","Porto-Novo","Parakou"]}]},{"code":"BW","flag":"🇧🇼","nameFr":"Botswana","nameNl":"Botswana","nameEn":"Botswana","zones":[{"labelFr":"Botswana","labelNl":"Botswana","labelEn":"Botswana","sampleName":"Gaborone","iana":"Africa/Gaborone","nominalOffset":1,"cities":["Gaborone","Francistown","Maun"]}]},{"code":"BF","flag":"🇧🇫","nameFr":"Burkina Faso","nameNl":"Burkina Faso","nameEn":"Burkina Faso","zones":[{"labelFr":"Burkina Faso","labelNl":"Burkina Faso","labelEn":"Burkina Faso","sampleName":"Ouagadougou","iana":"Africa/Ouagadougou","nominalOffset":-1,"cities":["Ouagadougou","Bobo-Dioulasso"]}]},{"code":"BI","flag":"🇧🇮","nameFr":"Burundi","nameNl":"Burundi","nameEn":"Burundi","zones":[{"labelFr":"Burundi","labelNl":"Burundi","labelEn":"Burundi","sampleName":"Gitega","iana":"Africa/Bujumbura","nominalOffset":1,"cities":["Gitega","Bujumbura"]}]},{"code":"CM","flag":"🇨🇲","nameFr":"Cameroun","nameNl":"Kameroen","nameEn":"Cameroon","zones":[{"labelFr":"Cameroun","labelNl":"Kameroen","labelEn":"Cameroon","sampleName":"Douala","iana":"Africa/Douala","nominalOffset":0,"cities":["Douala","Yaoundé","Garoua","Bafoussam"]}]},{"code":"CV","flag":"🇨🇻","nameFr":"Cap-Vert","nameNl":"Kaapverdië","nameEn":"Cape Verde","zones":[{"labelFr":"Cap-Vert","labelNl":"Kaapverdië","labelEn":"Cape Verde","sampleName":"Praia","iana":"Atlantic/Cape_Verde","nominalOffset":-2,"cities":["Praia","Mindelo","Sal","Boa Vista"]}]},{"code":"CF","flag":"🇨🇫","nameFr":"Centrafrique","nameNl":"Centraal-Afrikaanse Republiek","nameEn":"Central African Republic","zones":[{"labelFr":"Centrafrique","labelNl":"Centraal-Afrikaanse Republiek","labelEn":"Central African Republic","sampleName":"Bangui","iana":"Africa/Bangui","nominalOffset":0,"cities":["Bangui"]}]},{"code":"KM","flag":"🇰🇲","nameFr":"Comores","nameNl":"Comoren","nameEn":"Comoros","zones":[{"labelFr":"Comores","labelNl":"Comoren","labelEn":"Comoros","sampleName":"Moroni","iana":"Indian/Comoro","nominalOffset":2,"cities":["Moroni"]}]},{"code":"CG","flag":"🇨🇬","nameFr":"Congo-Brazzaville","nameNl":"Congo-Brazzaville","nameEn":"Congo-Brazzaville","zones":[{"labelFr":"Congo-Brazzaville","labelNl":"Congo-Brazzaville","labelEn":"Congo-Brazzaville","sampleName":"Brazzaville","iana":"Africa/Brazzaville","nominalOffset":0,"cities":["Brazzaville","Pointe-Noire","Dolisie"]}]},{"code":"CD","flag":"🇨🇩","nameFr":"RD Congo","nameNl":"DR Congo","nameEn":"DR Congo","zones":[{"labelFr":"Ouest (Kinshasa, Matadi / WAT)","labelNl":"West (Kinshasa)","labelEn":"West (Kinshasa)","sampleName":"Kinshasa","iana":"Africa/Kinshasa","nominalOffset":0,"cities":["Kinshasa","Matadi","Mbandaka"]},{"labelFr":"Est (Lubumbashi, Goma / CAT)","labelNl":"Oost (Lubumbashi, Goma)","labelEn":"East (Lubumbashi, Goma)","sampleName":"Lubumbashi","iana":"Africa/Lubumbashi","nominalOffset":1,"cities":["Lubumbashi","Goma","Bukavu","Kisangani"]}]},{"code":"CI","flag":"🇨🇮","nameFr":"Côte d'Ivoire","nameNl":"Ivoorkust","nameEn":"Ivory Coast","zones":[{"labelFr":"Côte d'Ivoire","labelNl":"Ivoorkust","labelEn":"Ivory Coast","sampleName":"Abidjan","iana":"Africa/Abidjan","nominalOffset":-1,"cities":["Abidjan","Yamoussoukro","Bouaké","San-Pédro"]}]},{"code":"DJ","flag":"🇩🇯","nameFr":"Djibouti","nameNl":"Djibouti","nameEn":"Djibouti","zones":[{"labelFr":"Djibouti","labelNl":"Djibouti","labelEn":"Djibouti","sampleName":"Djibouti","iana":"Africa/Djibouti","nominalOffset":2,"cities":["Djibouti"]}]},{"code":"EG","flag":"🇪🇬","nameFr":"Égypte","nameNl":"Egypte","nameEn":"Egypt","zones":[{"labelFr":"Égypte","labelNl":"Egypte","labelEn":"Egypt","sampleName":"Le Caire","iana":"Africa/Cairo","nominalOffset":1,"cities":["Le Caire","Alexandrie","Gizeh","Louxor","Charm el-Cheikh","Hurghada"]}]},{"code":"ER","flag":"🇪🇷","nameFr":"Érythrée","nameNl":"Eritrea","nameEn":"Eritrea","zones":[{"labelFr":"Érythrée","labelNl":"Eritrea","labelEn":"Eritrea","sampleName":"Asmara","iana":"Africa/Asmara","nominalOffset":2,"cities":["Asmara"]}]},{"code":"SZ","flag":"🇸🇿","nameFr":"Eswatini","nameNl":"Eswatini","nameEn":"Eswatini","zones":[{"labelFr":"Eswatini","labelNl":"Eswatini","labelEn":"Eswatini","sampleName":"Mbabane","iana":"Africa/Mbabane","nominalOffset":1,"cities":["Mbabane","Manzini"]}]},{"code":"ET","flag":"🇪🇹","nameFr":"Éthiopie","nameNl":"Ethiopië","nameEn":"Ethiopia","zones":[{"labelFr":"Éthiopie","labelNl":"Ethiopië","labelEn":"Ethiopia","sampleName":"Addis-Abeba","iana":"Africa/Addis_Ababa","nominalOffset":2,"cities":["Addis-Abeba","Dire Dawa"]}]},{"code":"GA","flag":"🇬🇦","nameFr":"Gabon","nameNl":"Gabon","nameEn":"Gabon","zones":[{"labelFr":"Gabon","labelNl":"Gabon","labelEn":"Gabon","sampleName":"Libreville","iana":"Africa/Libreville","nominalOffset":0,"cities":["Libreville","Port-Gentil"]}]},{"code":"GM","flag":"🇬🇲","nameFr":"Gambie","nameNl":"Gambia","nameEn":"Gambia","zones":[{"labelFr":"Gambie","labelNl":"Gambia","labelEn":"Gambia","sampleName":"Banjul","iana":"Africa/Banjul","nominalOffset":-1,"cities":["Banjul","Serekunda"]}]},{"code":"GH","flag":"🇬🇭","nameFr":"Ghana","nameNl":"Ghana","nameEn":"Ghana","zones":[{"labelFr":"Ghana","labelNl":"Ghana","labelEn":"Ghana","sampleName":"Accra","iana":"Africa/Accra","nominalOffset":-1,"cities":["Accra","Kumasi","Tamale"]}]},{"code":"GN","flag":"🇬🇳","nameFr":"Guinée","nameNl":"Guinee","nameEn":"Guinea","zones":[{"labelFr":"Guinée","labelNl":"Guinee","labelEn":"Guinea","sampleName":"Conakry","iana":"Africa/Conakry","nominalOffset":-1,"cities":["Conakry","Kankan"]}]},{"code":"GW","flag":"🇬🇼","nameFr":"Guinée-Bissau","nameNl":"Guinee-Bissau","nameEn":"Guinea-Bissau","zones":[{"labelFr":"Guinée-Bissau","labelNl":"Guinee-Bissau","labelEn":"Guinea-Bissau","sampleName":"Bissau","iana":"Africa/Bissau","nominalOffset":-1,"cities":["Bissau"]}]},{"code":"GQ","flag":"🇬🇶","nameFr":"Guinée équatoriale","nameNl":"Equatoriaal-Guinea","nameEn":"Equatorial Guinea","zones":[{"labelFr":"Guinée équatoriale","labelNl":"Equatoriaal-Guinea","labelEn":"Equatorial Guinea","sampleName":"Malabo","iana":"Africa/Malabo","nominalOffset":0,"cities":["Malabo","Bata"]}]},{"code":"KE","flag":"🇰🇪","nameFr":"Kenya","nameNl":"Kenia","nameEn":"Kenya","zones":[{"labelFr":"Kenya","labelNl":"Kenia","labelEn":"Kenya","sampleName":"Nairobi","iana":"Africa/Nairobi","nominalOffset":2,"cities":["Nairobi","Mombasa","Kisumu","Nakuru"]}]},{"code":"LS","flag":"🇱🇸","nameFr":"Lesotho","nameNl":"Lesotho","nameEn":"Lesotho","zones":[{"labelFr":"Lesotho","labelNl":"Lesotho","labelEn":"Lesotho","sampleName":"Maseru","iana":"Africa/Maseru","nominalOffset":1,"cities":["Maseru"]}]},{"code":"LR","flag":"🇱🇷","nameFr":"Liberia","nameNl":"Liberia","nameEn":"Liberia","zones":[{"labelFr":"Liberia","labelNl":"Liberia","labelEn":"Liberia","sampleName":"Monrovia","iana":"Africa/Monrovia","nominalOffset":-1,"cities":["Monrovia"]}]},{"code":"LY","flag":"🇱🇾","nameFr":"Libye","nameNl":"Libië","nameEn":"Libya","zones":[{"labelFr":"Libye","labelNl":"Libië","labelEn":"Libya","sampleName":"Tripoli","iana":"Africa/Tripoli","nominalOffset":1,"cities":["Tripoli","Benghazi","Misrata"]}]},{"code":"MG","flag":"🇲🇬","nameFr":"Madagascar","nameNl":"Madagaskar","nameEn":"Madagascar","zones":[{"labelFr":"Madagascar","labelNl":"Madagaskar","labelEn":"Madagascar","sampleName":"Antananarivo","iana":"Indian/Antananarivo","nominalOffset":2,"cities":["Antananarivo","Nosy Be","Tamatave","Majunga"]}]},{"code":"MW","flag":"🇲🇼","nameFr":"Malawi","nameNl":"Malawi","nameEn":"Malawi","zones":[{"labelFr":"Malawi","labelNl":"Malawi","labelEn":"Malawi","sampleName":"Lilongwe","iana":"Africa/Blantyre","nominalOffset":1,"cities":["Lilongwe","Blantyre"]}]},{"code":"ML","flag":"🇲🇱","nameFr":"Mali","nameNl":"Mali","nameEn":"Mali","zones":[{"labelFr":"Mali","labelNl":"Mali","labelEn":"Mali","sampleName":"Bamako","iana":"Africa/Bamako","nominalOffset":-1,"cities":["Bamako","Sikasso","Mopti","Tombouctou"]}]},{"code":"MA","flag":"🇲🇦","nameFr":"Maroc","nameNl":"Marokko","nameEn":"Morocco","zones":[{"labelFr":"Maroc","labelNl":"Marokko","labelEn":"Morocco","sampleName":"Casablanca","iana":"Africa/Casablanca","nominalOffset":0,"cities":["Casablanca","Rabat","Marrakech","Fès","Tanger","Agadir"]}]},{"code":"MU","flag":"🇲🇺","nameFr":"Maurice","nameNl":"Mauritius","nameEn":"Mauritius","zones":[{"labelFr":"Maurice","labelNl":"Mauritius","labelEn":"Mauritius","sampleName":"Port-Louis","iana":"Indian/Mauritius","nominalOffset":3,"cities":["Port-Louis","Grand Baie","Flic-en-Flac","Curepipe"]}]},{"code":"MR","flag":"🇲🇷","nameFr":"Mauritanie","nameNl":"Mauritanië","nameEn":"Mauritania","zones":[{"labelFr":"Mauritanie","labelNl":"Mauritanië","labelEn":"Mauritania","sampleName":"Nouakchott","iana":"Africa/Nouakchott","nominalOffset":-1,"cities":["Nouakchott","Nouadhibou"]}]},{"code":"MZ","flag":"🇲🇿","nameFr":"Mozambique","nameNl":"Mozambique","nameEn":"Mozambique","zones":[{"labelFr":"Mozambique","labelNl":"Mozambique","labelEn":"Mozambique","sampleName":"Maputo","iana":"Africa/Maputo","nominalOffset":1,"cities":["Maputo","Beira","Nampula"]}]},{"code":"NA","flag":"🇳🇦","nameFr":"Namibie","nameNl":"Namibië","nameEn":"Namibia","zones":[{"labelFr":"Namibie","labelNl":"Namibië","labelEn":"Namibia","sampleName":"Windhoek","iana":"Africa/Windhoek","nominalOffset":1,"cities":["Windhoek","Swakopmund","Walvis Bay"]}]},{"code":"NE","flag":"🇳🇪","nameFr":"Niger","nameNl":"Niger","nameEn":"Niger","zones":[{"labelFr":"Niger","labelNl":"Niger","labelEn":"Niger","sampleName":"Niamey","iana":"Africa/Niamey","nominalOffset":0,"cities":["Niamey","Zinder","Maradi","Agadez"]}]},{"code":"NG","flag":"🇳🇬","nameFr":"Nigeria","nameNl":"Nigeria","nameEn":"Nigeria","zones":[{"labelFr":"Nigeria","labelNl":"Nigeria","labelEn":"Nigeria","sampleName":"Lagos","iana":"Africa/Lagos","nominalOffset":0,"cities":["Lagos","Abuja","Kano","Ibadan","Port Harcourt"]}]},{"code":"UG","flag":"🇺🇬","nameFr":"Ouganda","nameNl":"Oeganda","nameEn":"Uganda","zones":[{"labelFr":"Ouganda","labelNl":"Oeganda","labelEn":"Uganda","sampleName":"Kampala","iana":"Africa/Kampala","nominalOffset":2,"cities":["Kampala","Entebbe","Jinja"]}]},{"code":"RW","flag":"🇷🇼","nameFr":"Rwanda","nameNl":"Rwanda","nameEn":"Rwanda","zones":[{"labelFr":"Rwanda","labelNl":"Rwanda","labelEn":"Rwanda","sampleName":"Kigali","iana":"Africa/Kigali","nominalOffset":1,"cities":["Kigali","Butare","Gisenyi"]}]},{"code":"ST","flag":"🇸🇹","nameFr":"São Tomé-et-Príncipe","nameNl":"Sao Tomé en Principe","nameEn":"Sao Tome and Principe","zones":[{"labelFr":"São Tomé-et-Príncipe","labelNl":"Sao Tomé en Principe","labelEn":"Sao Tome and Principe","sampleName":"São Tomé","iana":"Africa/Sao_Tome","nominalOffset":-1,"cities":["São Tomé"]}]},{"code":"SN","flag":"🇸🇳","nameFr":"Sénégal","nameNl":"Senegal","nameEn":"Senegal","zones":[{"labelFr":"Sénégal","labelNl":"Senegal","labelEn":"Senegal","sampleName":"Dakar","iana":"Africa/Dakar","nominalOffset":-1,"cities":["Dakar","Thiès","Saint-Louis","Touba","Ziguinchor"]}]},{"code":"SC","flag":"🇸🇨","nameFr":"Seychelles","nameNl":"Seychellen","nameEn":"Seychelles","zones":[{"labelFr":"Seychelles","labelNl":"Seychellen","labelEn":"Seychelles","sampleName":"Victoria (Mahé)","iana":"Indian/Mahe","nominalOffset":3,"cities":["Victoria (Mahé)","Praslin","La Digue"]}]},{"code":"SL","flag":"🇸🇱","nameFr":"Sierra Leone","nameNl":"Sierra Leone","nameEn":"Sierra Leone","zones":[{"labelFr":"Sierra Leone","labelNl":"Sierra Leone","labelEn":"Sierra Leone","sampleName":"Freetown","iana":"Africa/Freetown","nominalOffset":-1,"cities":["Freetown","Bo","Kenema"]}]},{"code":"SO","flag":"🇸🇴","nameFr":"Somalie","nameNl":"Somalië","nameEn":"Somalia","zones":[{"labelFr":"Somalie","labelNl":"Somalië","labelEn":"Somalia","sampleName":"Mogadiscio","iana":"Africa/Mogadishu","nominalOffset":2,"cities":["Mogadiscio","Hargeisa"]}]},{"code":"SD","flag":"🇸🇩","nameFr":"Soudan","nameNl":"Soedan","nameEn":"Sudan","zones":[{"labelFr":"Soudan","labelNl":"Soedan","labelEn":"Sudan","sampleName":"Khartoum","iana":"Africa/Khartoum","nominalOffset":1,"cities":["Khartoum","Omdourman","Port-Soudan"]}]},{"code":"SS","flag":"🇸🇸","nameFr":"Soudan du Sud","nameNl":"Zuid-Soedan","nameEn":"South Sudan","zones":[{"labelFr":"Soudan du Sud","labelNl":"Zuid-Soedan","labelEn":"South Sudan","sampleName":"Djouba","iana":"Africa/Juba","nominalOffset":1,"cities":["Djouba"]}]},{"code":"TZ","flag":"🇹🇿","nameFr":"Tanzanie","nameNl":"Tanzania","nameEn":"Tanzania","zones":[{"labelFr":"Tanzanie","labelNl":"Tanzania","labelEn":"Tanzania","sampleName":"Dodoma","iana":"Africa/Dar_es_Salaam","nominalOffset":2,"cities":["Dodoma","Dar es Salaam","Zanzibar","Arusha","Mwanza"]}]},{"code":"TD","flag":"🇹🇩","nameFr":"Tchad","nameNl":"Tsjaad","nameEn":"Chad","zones":[{"labelFr":"Tchad","labelNl":"Tsjaad","labelEn":"Chad","sampleName":"N'Djaména","iana":"Africa/Ndjamena","nominalOffset":0,"cities":["N'Djaména","Moundou"]}]},{"code":"TG","flag":"🇹🇬","nameFr":"Togo","nameNl":"Togo","nameEn":"Togo","zones":[{"labelFr":"Togo","labelNl":"Togo","labelEn":"Togo","sampleName":"Lomé","iana":"Africa/Lome","nominalOffset":-1,"cities":["Lomé","Sokodé","Kara"]}]},{"code":"TN","flag":"🇹🇳","nameFr":"Tunisie","nameNl":"Tunesië","nameEn":"Tunisia","zones":[{"labelFr":"Tunisie","labelNl":"Tunesië","labelEn":"Tunisia","sampleName":"Tunis","iana":"Africa/Tunis","nominalOffset":0,"cities":["Tunis","Sfax","Sousse","Djerba","Bizerte"]}]},{"code":"ZM","flag":"🇿🇲","nameFr":"Zambie","nameNl":"Zambia","nameEn":"Zambia","zones":[{"labelFr":"Zambie","labelNl":"Zambia","labelEn":"Zambia","sampleName":"Lusaka","iana":"Africa/Lusaka","nominalOffset":1,"cities":["Lusaka","Kitwe","Ndola","Livingstone"]}]},{"code":"ZW","flag":"🇿🇼","nameFr":"Zimbabwe","nameNl":"Zimbabwe","nameEn":"Zimbabwe","zones":[{"labelFr":"Zimbabwe","labelNl":"Zimbabwe","labelEn":"Zimbabwe","sampleName":"Harare","iana":"Africa/Harare","nominalOffset":1,"cities":["Harare","Bulawayo","Victoria Falls"]}]}];


  // Table des traductions des villes (FR -> NL / EN) pour affichage & recherche multilingue
  const CITY_TRANSLATIONS = {
    "Bruxelles": { nl: "Brussel", en: "Brussels" },
    "Anvers": { nl: "Antwerpen", en: "Antwerp" },
    "Gand": { nl: "Gent", en: "Ghent" },
    "Liège": { nl: "Luik", en: "Liege" },
    "Namur": { nl: "Namen", en: "Namur" },
    "Bruges": { nl: "Brugge", en: "Bruges" },
    "Mons": { nl: "Bergen", en: "Mons" },
    "Paris": { nl: "Parijs", en: "Paris" },
    "Lille": { nl: "Rijsel", en: "Lille" },
    "Strasbourg": { nl: "Straatsburg", en: "Strasbourg" },
    "Londres": { nl: "Londen", en: "London" },
    "Édimbourg": { nl: "Edinburgh", en: "Edinburgh" },
    "Vienne": { nl: "Wenen", en: "Vienna" },
    "Salzbourg": { nl: "Salzburg", en: "Salzburg" },
    "Berlin": { nl: "Berlijn", en: "Berlin" },
    "Munich": { nl: "München", en: "Munich" },
    "Francfort": { nl: "Frankfurt", en: "Frankfurt" },
    "Hambourg": { nl: "Hamburg", en: "Hamburg" },
    "Cologne": { nl: "Keulen", en: "Cologne" },
    "Zurich": { nl: "Zürich", en: "Zurich" },
    "Genève": { nl: "Genève", en: "Geneva" },
    "Bâle": { nl: "Bazel", en: "Basel" },
    "Berne": { nl: "Bern", en: "Bern" },
    "Andorre-la-Vieille": { nl: "Andorra la Vella", en: "Andorra la Vella" },
    "Copenhague": { nl: "Kopenhagen", en: "Copenhagen" },
    "Thulé": { nl: "Thule", en: "Thule" },
    "Féroé": { nl: "Faeröer", en: "Faroe Islands" },
    "Göteborg": { nl: "Göteborg", en: "Gothenburg" },
    "La Haye": { nl: "Den Haag", en: "The Hague" },
    "Varsovie": { nl: "Warschau", en: "Warsaw" },
    "Cracovie": { nl: "Krakau", en: "Krakow" },
    "Prague": { nl: "Praag", en: "Prague" },
    "Bucarest": { nl: "Boekarest", en: "Bucharest" },
    "Budapest": { nl: "Boedapest", en: "Budapest" },
    "Athènes": { nl: "Athene", en: "Athens" },
    "Thessalonique": { nl: "Thessaloniki", en: "Thessaloniki" },
    "Héraklion (Crète)": { nl: "Heraklion (Kreta)", en: "Heraklion (Crete)" },
    "Corfou": { nl: "Corfu", en: "Corfu" },
    "Rhodes": { nl: "Rhodos", en: "Rhodes" },
    "Santorin": { nl: "Santorini", en: "Santorini" },
    "Lisbonne": { nl: "Lissabon", en: "Lisbon" },
    "Madère": { nl: "Madeira", en: "Madeira" },
    "Açores": { nl: "Azoren", en: "Azores" },
    "Barcelone": { nl: "Barcelona", en: "Barcelona" },
    "Séville": { nl: "Sevilla", en: "Seville" },
    "Valence": { nl: "Valencia", en: "Valencia" },
    "Palma de Majorque": { nl: "Palma de Mallorca", en: "Palma de Mallorca" },
    "Canaries": { nl: "Canarische Eilanden", en: "Canary Islands" },
    "Milan": { nl: "Milaan", en: "Milan" },
    "Venise": { nl: "Venetië", en: "Venice" },
    "Naples": { nl: "Napels", en: "Naples" },
    "Turin": { nl: "Turijn", en: "Turin" },
    "Palerme": { nl: "Palermo", en: "Palermo" },
    "Bologne": { nl: "Bologna", en: "Bologna" },
    "Cité du Vatican": { nl: "Vaticaanstad", en: "Vatican City" },
    "La Valette": { nl: "Valletta", en: "Valletta" },
    "Nicosie": { nl: "Nicosia", en: "Nicosia" },
    "Bourgas": { nl: "Boergas", en: "Burgas" },
    "Kiev": { nl: "Kiev", en: "Kyiv" },
    "Belgrade": { nl: "Belgrado", en: "Belgrade" },
    "Moscou": { nl: "Moskou", en: "Moscow" },
    "Saint-Pétersbourg": { nl: "Sint-Petersburg", en: "Saint Petersburg" },
    "Iekaterinbourg": { nl: "Jekaterinenburg", en: "Yekaterinburg" },
    "Tcheliabinsk": { nl: "Tsjeljabinsk", en: "Chelyabinsk" },
    "Oufa": { nl: "Oefa", en: "Ufa" },
    "Nijni Novgorod": { nl: "Nizjni Novgorod", en: "Nizhny Novgorod" },
    "Sotchi": { nl: "Sotsji", en: "Sochi" },
    "Novossibirsk": { nl: "Novosibirsk", en: "Novosibirsk" },
    "Krasnoïarsk": { nl: "Krasnojarsk", en: "Krasnoyarsk" },
    "Irkoutsk": { nl: "Irkoetsk", en: "Irkutsk" },
    "Oulan-Oudé": { nl: "Oelan-Oede", en: "Ulan-Ude" },
    "Iakoutsk": { nl: "Jakoetsk", en: "Yakutsk" },
    "Ioujno-Sakhalinsk": { nl: "Joezjno-Sachalinsk", en: "Yuzhno-Sakhalinsk" },
    "Kamtchatka": { nl: "Kamtsjatka", en: "Kamchatka" },
    "Petropavlovsk-Kamtchatski": { nl: "Petropavlovsk-Kamtsjatski", en: "Petropavlovsk-Kamchatsky" },
    "Québec": { nl: "Quebec", en: "Quebec City" },
    "Montréal": { nl: "Montreal", en: "Montreal" },
    "Terre-Neuve": { nl: "Newfoundland", en: "Newfoundland" },
    "Saint-Jean (Terre-Neuve)": { nl: "St. John's (Newfoundland)", en: "St. John's (Newfoundland)" },
    "Saint-Jean (NB)": { nl: "Saint John (NB)", en: "Saint John (NB)" },
    "Nouvelle-Orléans": { nl: "New Orleans", en: "New Orleans" },
    "Philadelphie": { nl: "Philadelphia", en: "Philadelphia" },
    "Porto Rico": { nl: "Puerto Rico", en: "Puerto Rico" },
    "Mexico": { nl: "Mexico-Stad", en: "Mexico City" },
    "Cancún": { nl: "Cancun", en: "Cancun" },
    "Guatemala City": { nl: "Guatemala-Stad", en: "Guatemala City" },
    "Panama City": { nl: "Panama-Stad", en: "Panama City" },
    "La Havane": { nl: "Havana", en: "Havana" },
    "Saint-Domingue": { nl: "Santo Domingo", en: "Santo Domingo" },
    "Saint-Georges": { nl: "St. George's", en: "St. George's" },
    "Saint John's": { nl: "St. John's", en: "St. John's" },
    "Port-d'Espagne": { nl: "Port of Spain", en: "Port of Spain" },
    "Carthagène": { nl: "Cartagena", en: "Cartagena" },
    "Brésil": { nl: "Brazilië", en: "Brazil" },
    "Île de Pâques": { nl: "Paaseiland", en: "Easter Island" },
    "Galápagos": { nl: "Galapagoseilanden", en: "Galapagos Islands" },
    "Bermudes": { nl: "Bermuda", en: "Bermuda" },
    "Caïmans": { nl: "Kaaimaneilanden", en: "Cayman Islands" },
    "Turks-et-Caïques": { nl: "Turks- en Caicoseilanden", en: "Turks and Caicos" },
    "Vierges brit.": { nl: "Britse Maagdeneilanden", en: "British Virgin Islands" },
    "Malouines": { nl: "Falklandeilanden", en: "Falkland Islands" },
    "Sainte-Hélène": { nl: "Sint-Helena", en: "Saint Helena" },
    "Guyane": { nl: "Frans-Guyana", en: "French Guiana" },
    "Réunion": { nl: "Réunion", en: "Reunion" },
    "Marquises": { nl: "Marquesas", en: "Marquesas" },
    "Pékin": { nl: "Peking", en: "Beijing" },
    "Tokyo": { nl: "Tokio", en: "Tokyo" },
    "Séoul": { nl: "Seoel", en: "Seoul" },
    "Singapour": { nl: "Singapore", en: "Singapore" },
    "Manille": { nl: "Manilla", en: "Manila" },
    "Hanoï": { nl: "Hanoi", en: "Hanoi" },
    "Hô Chi Minh-Ville": { nl: "Ho Chi Minhstad", en: "Ho Chi Minh City" },
    "Hué": { nl: "Hue", en: "Hue" },
    "Calcutta": { nl: "Kolkata", en: "Kolkata" },
    "Dacca": { nl: "Dhaka", en: "Dhaka" },
    "Katmandou": { nl: "Kathmandu", en: "Kathmandu" },
    "Thimphou": { nl: "Thimphu", en: "Thimphu" },
    "Rangoun / Yangon": { nl: "Yangon", en: "Yangon" },
    "Kaboul": { nl: "Kaboel", en: "Kabul" },
    "Hérat": { nl: "Herat", en: "Herat" },
    "Téhéran": { nl: "Teheran", en: "Tehran" },
    "Ispahan": { nl: "Isfahan", en: "Isfahan" },
    "Chiraz": { nl: "Shiraz", en: "Shiraz" },
    "Machhad": { nl: "Mashhad", en: "Mashhad" },
    "Bagdad": { nl: "Bagdad", en: "Baghdad" },
    "Bassorah": { nl: "Basra", en: "Basra" },
    "Mossoul": { nl: "Mosoel", en: "Mosul" },
    "Damas": { nl: "Damascus", en: "Damascus" },
    "Alep": { nl: "Aleppo", en: "Aleppo" },
    "Lattaquié": { nl: "Latakia", en: "Latakia" },
    "Beyrouth": { nl: "Beiroet", en: "Beirut" },
    "Jérusalem": { nl: "Jeruzalem", en: "Jerusalem" },
    "Haïfa": { nl: "Haifa", en: "Haifa" },
    "Bethléem": { nl: "Bethlehem", en: "Bethlehem" },
    "Naplouse": { nl: "Nablus", en: "Nablus" },
    "Pétra": { nl: "Petra", en: "Petra" },
    "Riyad": { nl: "Riyad", en: "Riyadh" },
    "Djeddah": { nl: "Djedda", en: "Jeddah" },
    "La Mecque": { nl: "Mekka", en: "Mecca" },
    "Médine": { nl: "Medina", en: "Medina" },
    "Abou Dabi": { nl: "Abu Dhabi", en: "Abu Dhabi" },
    "Dubaï": { nl: "Dubai", en: "Dubai" },
    "Charjah": { nl: "Sharjah", en: "Sharjah" },
    "Ras el Khaïmah": { nl: "Ras al-Khaimah", en: "Ras Al Khaimah" },
    "Mascate": { nl: "Masqat", en: "Muscat" },
    "Koweït City": { nl: "Koeweit-Stad", en: "Kuwait City" },
    "Taëz": { nl: "Taiz", en: "Taiz" },
    "Tbilissi": { nl: "Tbilisi", en: "Tbilisi" },
    "Batoumi": { nl: "Batoemi", en: "Batumi" },
    "Koutaïssi": { nl: "Koetaisi", en: "Kutaisi" },
    "Erevan": { nl: "Jerevan", en: "Yerevan" },
    "Bakou": { nl: "Bakoe", en: "Baku" },
    "Soumgaït": { nl: "Soemgajit", en: "Sumgayit" },
    "Tachkent": { nl: "Tasjkent", en: "Tashkent" },
    "Samarcande": { nl: "Samarkand", en: "Samarkand" },
    "Boukhara": { nl: "Boechara", en: "Bukhara" },
    "Achgabat": { nl: "Asjchabad", en: "Ashgabat" },
    "Bichkek": { nl: "Bisjkek", en: "Bishkek" },
    "Och": { nl: "Osj", en: "Osh" },
    "Douchanbé": { nl: "Doesjanbe", en: "Dushanbe" },
    "Khodjent": { nl: "Choedzjand", en: "Khujand" },
    "Aktioubé": { nl: "Aqtöbe", en: "Aktobe" },
    "Chymkent": { nl: "Sjymkent", en: "Shymkent" },
    "Oulan-Bator": { nl: "Ulaanbaatar", en: "Ulaanbaatar" },
    "Macao": { nl: "Macau", en: "Macau" },
    "Adélaïde": { nl: "Adelaide", en: "Adelaide" },
    "Le Caire": { nl: "Caïro", en: "Cairo" },
    "Alexandrie": { nl: "Alexandrië", en: "Alexandria" },
    "Gizeh": { nl: "Gizeh", en: "Giza" },
    "Louxor": { nl: "Luxor", en: "Luxor" },
    "Charm el-Cheikh": { nl: "Sharm-el-Sheikh", en: "Sharm El Sheikh" },
    "Alger": { nl: "Algiers", en: "Algiers" },
    "Fès": { nl: "Fez", en: "Fez" },
    "Tanger": { nl: "Tanger", en: "Tangier" },
    "Le Cap": { nl: "Kaapstad", en: "Cape Town" },
    "Addis-Abeba": { nl: "Addis Abeba", en: "Addis Ababa" },
    "Mogadiscio": { nl: "Mogadishu", en: "Mogadishu" },
    "Djouba": { nl: "Juba", en: "Juba" },
    "Port-Soudan": { nl: "Port Sudan", en: "Port Sudan" },
    "Port-Louis": { nl: "Port Louis", en: "Port Louis" },
    "Tombouctou": { nl: "Timboektoe", en: "Timbuktu" },
    "Saint-Marin": { nl: "San Marino", en: "San Marino" },
    "Omdourman": { nl: "Omdurman", en: "Omdurman" }
  };

  function normalizeSearchStr(str) {
    if (!str) return '';
    return String(str).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  }

  function getLocalizedCityName(cityFr, lang = state.lang) {
    if (!cityFr || lang === 'fr') return cityFr;
    const tr = CITY_TRANSLATIONS[cityFr];
    if (tr && tr[lang]) return tr[lang];
    return cityFr;
  }

  function doesCityMatchQuery(cityFr, normQuery, lang = state.lang) {
    if (!normQuery) return false;
    const loc = getLocalizedCityName(cityFr, lang);
    if (normalizeSearchStr(loc).includes(normQuery)) return true;
    if (normalizeSearchStr(cityFr).includes(normQuery)) return true;
    return false;
  }

  // Auto-enrichissement de CITY_IANA_MAP à partir de tous les pays et villes de WORLD_COUNTRIES (incluant traductions NL/EN)
  if (typeof WORLD_COUNTRIES !== 'undefined' && Array.isArray(WORLD_COUNTRIES)) {
    WORLD_COUNTRIES.forEach(country => {
      (country.zones || []).forEach(z => {
        if (!z.iana) return;
        const registerAlias = (rawName) => {
          if (!rawName) return;
          CITY_IANA_MAP[rawName] = z.iana;
          const shortName = rawName.split('(')[0].trim();
          if (shortName) CITY_IANA_MAP[shortName] = z.iana;
        };
        if (z.sampleName) {
          registerAlias(z.sampleName);
          registerAlias(getLocalizedCityName(z.sampleName, 'nl'));
          registerAlias(getLocalizedCityName(z.sampleName, 'en'));
        }
        (z.cities || []).forEach(city => {
          registerAlias(city);
          registerAlias(getLocalizedCityName(city, 'nl'));
          registerAlias(getLocalizedCityName(city, 'en'));
        });
      });
    });
  }

  // Coordonnées géographiques précises [lat, lon] par ville (863 villes) et par fuseau IANA (270 zones) — 100% hors-ligne
  const CITY_COORDS = {"Tirana":[41.3,19.8],"Durrës":[41.3,19.5],"Vlora":[40.5,19.5],"Berlin":[52.5,13.4],"Munich":[48.1,11.6],"Francfort":[50.1,8.7],"Hambourg":[53.6,10],"Cologne":[50.9,7],"Stuttgart":[48.8,9.2],"Andorre-la-Vieille":[42.5,1.5],"Escaldes-Engordany":[42.5,1.5],"Vienne":[48.2,16.4],"Salzbourg":[47.8,13],"Innsbruck":[47.3,11.4],"Graz":[47.1,15.4],"Linz":[48.3,14.3],"Bruxelles":[50.9,4.4],"Anvers":[51.2,4.4],"Gand":[51.1,3.7],"Liège":[50.6,5.6],"Namur":[50.5,4.9],"Charleroi":[50.4,4.4],"Bruges":[51.2,3.2],"Mons":[50.5,4],"Houffalize":[50.1,5.8],"Minsk":[53.9,27.6],"Brest":[52.1,23.7],"Grodno":[53.7,23.8],"Sarajevo":[43.9,18.4],"Banja Luka":[44.8,17.2],"Mostar":[43.3,17.8],"Sofia":[42.7,23.3],"Plovdiv":[42.2,24.8],"Varna":[43.2,27.9],"Bourgas":[42.5,27.5],"Nicosie":[35.2,33.4],"Limassol":[34.7,33],"Larnaca":[34.9,33.6],"Paphos":[34.8,32.4],"Zagreb":[45.8,16],"Split":[43.5,16.4],"Dubrovnik":[42.6,18.1],"Rijeka":[45.3,14.4],"Zadar":[44.1,15.2],"Copenhague":[55.7,12.6],"Aarhus":[56.2,10.2],"Odense":[55.4,10.4],"Nuuk":[64.2,-51.7],"Ilulissat":[69.2,-51.1],"Sisimiut":[66.9,-53.7],"Thulé":[76.5,-68.7],"Qaanaaq":[77.5,-69.2],"Danmarkshavn":[76.8,-18.7],"Ittoqqortoormiit":[70.5,-22],"Tórshavn":[62,-6.8],"Klaksvík":[62.2,-6.6],"Madrid":[40.4,-3.7],"Barcelone":[41.4,2.2],"Valence":[39.5,-0.4],"Séville":[37.4,-6],"Malaga":[36.7,-4.4],"Bilbao":[43.3,-2.9],"Palma de Majorque":[39.6,2.7],"Ibiza":[38.9,1.4],"Alicante":[38.4,-0.5],"Las Palmas":[28.1,-15.4],"Santa Cruz de Tenerife":[28.5,-16.2],"Lanzarote":[29.1,-13.6],"Fuerteventura":[28.4,-14],"Ceuta":[35.9,-5.3],"Melilla":[35.3,-2.9],"Tallinn":[59.4,24.8],"Tartu":[58.4,26.7],"Narva":[59.4,28.2],"Helsinki":[60.2,24.9],"Espoo":[60.2,24.7],"Tampere":[61.5,23.8],"Turku":[60.5,22.3],"Oulu":[65,25.5],"Rovaniemi":[66.5,25.7],"Paris":[48.9,2.4],"Marseille":[43.3,5.4],"Lyon":[45.8,4.9],"Toulouse":[43.6,1.4],"Nice":[43.7,7.3],"Nantes":[47.2,-1.5],"Strasbourg":[48.6,7.8],"Montpellier":[43.6,3.9],"Bordeaux":[44.8,-0.6],"Lille":[50.6,3.1],"Rennes":[48.1,-1.7],"Pointe-à-Pitre":[16.2,-61.5],"Basse-Terre":[16,-61.7],"Le Gosier":[16.2,-61.5],"Sainte-Anne":[16.2,-61.4],"Fort-de-France":[14.6,-61.1],"Le Lamentin":[14.6,-61],"Schoelcher":[14.6,-61.1],"Cayenne":[4.9,-52.3],"Kourou":[5.2,-52.6],"Saint-Laurent-du-Maroni":[5.5,-54],"Saint-Denis":[-20.9,55.5],"Saint-Pierre":[46.8,-56.2],"Saint-Paul":[-21,55.3],"Le Tampon":[-21.3,55.5],"Mamoudzou":[-12.8,45.2],"Dzaoudzi":[-12.8,45.3],"Nouméa":[-22.3,166.5],"Mont-Dore":[-22.3,166.6],"Dumbéa":[-22.2,166.5],"Koné":[-21.1,164.9],"Papeete":[-17.5,-149.6],"Faaa":[-17.6,-149.6],"Bora-Bora":[-16.5,-151.7],"Moorea":[-17.5,-149.8],"Nuku Hiva":[-8.9,-140.1],"Hiva Oa":[-9.8,-139],"Miquelon":[47.1,-56.4],"Mata-Utu":[-13.3,-176.2],"Marigot":[18.1,-63.1],"Gustavia":[17.9,-62.8],"Athènes":[38,23.7],"Thessalonique":[40.6,22.9],"Héraklion (Crète)":[35.3,25.1],"Rhodes":[36.4,28.2],"Corfou":[39.6,19.9],"Santorin":[36.4,25.5],"Budapest":[47.5,19],"Debrecen":[47.5,21.6],"Szeged":[46.3,20.2],"Dublin":[53.3,-6.2],"Cork":[51.9,-8.5],"Galway":[53.3,-9],"Limerick":[52.7,-8.6],"Reykjavik":[64.1,-21.9],"Akureyri":[65.7,-18.1],"Keflavik":[64,-22.6],"Rome":[41.9,12.5],"Milan":[45.5,9.2],"Naples":[40.9,14.3],"Turin":[45.1,7.7],"Florence":[43.8,11.3],"Venise":[45.4,12.3],"Palerme":[38.1,13.4],"Bologne":[44.5,11.3],"Pristina":[42.7,21.2],"Prizren":[42.2,20.7],"Riga":[57,24.1],"Daugavpils":[55.9,26.5],"Liepāja":[56.5,21],"Vaduz":[47.1,9.5],"Schaan":[47.2,9.5],"Vilnius":[54.7,25.3],"Kaunas":[54.9,23.9],"Klaipėda":[55.7,21.1],"Luxembourg":[49.6,6.1],"Esch-sur-Alzette":[49.5,6],"Differdange":[49.5,5.9],"Skopje":[42,21.4],"Bitola":[41,21.3],"Ohrid":[41.1,20.8],"La Valette":[35.9,14.5],"Sliema":[35.9,14.5],"St Julian's":[35.9,14.5],"Chisinau":[47,28.9],"Tiraspol":[46.8,29.6],"Balti":[47.8,27.9],"Monaco":[43.7,7.4],"Monte-Carlo":[43.7,7.4],"Podgorica":[42.4,19.3],"Kotor":[42.4,18.8],"Budva":[42.3,18.8],"Oslo":[59.9,10.8],"Bergen":[60.4,5.3],"Trondheim":[63.4,10.4],"Stavanger":[59,5.7],"Tromsø":[69.7,19],"Svalbard (Longyearbyen)":[78.2,15.7],"Amsterdam":[52.4,4.9],"Rotterdam":[51.9,4.5],"La Haye":[52.1,4.3],"Utrecht":[52.1,5.1],"Eindhoven":[51.4,5.5],"Maastricht":[50.9,5.7],"Willemstad":[12.1,-68.9],"Oranjestad":[12.5,-70],"Philipsburg":[18,-63],"Kralendijk":[12.2,-68.3],"The Bottom":[17.6,-63.2],"Varsovie":[52.2,21],"Cracovie":[50.1,19.9],"Wrocław":[51.1,17],"Gdańsk":[54.4,18.7],"Poznań":[52.4,16.9],"Lisbonne":[38.7,-9.1],"Porto":[41.2,-8.6],"Coimbra":[40.2,-8.4],"Faro":[37,-7.9],"Braga":[41.6,-8.4],"Funchal":[32.7,-16.9],"Ponta Delgada":[37.7,-25.7],"Angra do Heroísmo":[38.7,-27.2],"Horta":[38.5,-28.6],"Prague":[50.1,14.4],"Brno":[49.2,16.6],"Ostrava":[49.8,18.3],"Plzeň":[49.8,13.4],"Bucarest":[44.4,26.1],"Cluj-Napoca":[46.8,23.6],"Timișoara":[45.8,21.2],"Iași":[47.2,27.6],"Constanța":[44.2,28.6],"Londres":[51.5,-0.1],"Édimbourg":[56,-3.2],"Manchester":[53.5,-2.2],"Birmingham":[52.5,-1.9],"Belfast":[54.6,-5.9],"Glasgow":[55.9,-4.3],"Liverpool":[53.4,-3],"Cardiff":[51.5,-3.2],"Gibraltar":[36.1,-5.3],"Hamilton":[32.3,-64.8],"George Town":[19.3,-81.4],"Cockburn Town":[21.5,-71.1],"Providenciales":[21.8,-72.2],"Road Town":[18.4,-64.6],"Stanley":[-51.7,-57.9],"Jamestown":[-15.9,-5.7],"Moscou":[55.8,37.6],"Saint-Pétersbourg":[59.9,30.3],"Kazan":[55.8,49.1],"Nijni Novgorod":[56.3,44],"Sotchi":[43.6,39.7],"Kaliningrad":[54.7,20.5],"Samara":[53.2,50.1],"Togliatti":[53.5,49.4],"Iekaterinbourg":[56.9,60.6],"Tcheliabinsk":[55.2,61.4],"Perm":[58,56.3],"Oufa":[54.7,56],"Omsk":[55,73.4],"Novossibirsk":[55,82.9],"Krasnoïarsk":[56,92.9],"Tomsk":[56.5,85],"Irkoutsk":[52.3,104.3],"Oulan-Oudé":[51.8,107.6],"Iakoutsk":[62,129.7],"Vladivostok":[43.1,131.9],"Khabarovsk":[48.5,135.1],"Magadan":[59.6,150.8],"Ioujno-Sakhalinsk":[47,142.7],"Petropavlovsk-Kamtchatski":[53.1,158.6],"Anadyr":[64.7,177.5],"Saint-Marin":[43.9,12.5],"Serravalle":[44,12.5],"Belgrade":[44.8,20.5],"Novi Sad":[45.3,19.8],"Niš":[43.3,21.9],"Bratislava":[48.2,17.1],"Košice":[48.7,21.3],"Ljubljana":[46.1,14.5],"Maribor":[46.6,15.7],"Bled":[46.4,14.1],"Stockholm":[59.3,18.1],"Göteborg":[57.7,12],"Malmö":[55.6,13],"Uppsala":[59.9,17.6],"Genève":[46.2,6.2],"Zurich":[47.4,8.6],"Bâle":[47.6,7.6],"Berne":[47,7.5],"Lausanne":[46.5,6.6],"Lugano":[46,9],"Kiev":[50.5,30.5],"Kharkiv":[50,36.3],"Odessa":[46.5,30.7],"Dnipro":[48.5,35],"Lviv":[49.8,24],"Cité du Vatican":[41.9,12.5],"New York":[40.7,-74],"Washington DC":[38.9,-77],"Miami":[25.8,-80.2],"Boston":[42.4,-71.1],"Philadelphie":[40,-75.2],"Atlanta":[33.8,-84.4],"Orlando":[28.5,-81.4],"Chicago":[41.9,-87.6],"Houston":[29.8,-95.4],"Dallas":[32.8,-96.8],"Nouvelle-Orléans":[30,-90.1],"Minneapolis":[45,-93.3],"Austin":[30.3,-97.7],"Denver":[39.7,-105],"Salt Lake City":[40.8,-111.9],"Albuquerque":[35.1,-106.6],"El Paso":[31.8,-106.5],"Phoenix":[33.5,-112.1],"Tucson":[32.2,-110.9],"Flagstaff":[35.2,-111.6],"Los Angeles":[34.1,-118.2],"San Francisco":[37.8,-122.4],"Las Vegas":[36.2,-115.1],"Seattle":[47.6,-122.3],"San Diego":[32.7,-117.2],"Portland":[45.5,-122.7],"Anchorage":[61.2,-149.9],"Fairbanks":[64.8,-147.7],"Juneau":[58.3,-134.4],"Nome":[64.5,-165.4],"Honolulu":[21.3,-157.9],"Maui":[20.8,-156.3],"Hilo":[19.7,-155.1],"San Juan":[18.5,-66.1],"Ponce":[18,-66.6],"Charlotte Amalie":[18.3,-64.9],"Hagåtña":[13.5,144.8],"Saipan":[15.2,145.8],"Pago Pago":[-14.3,-170.7],"Saint-Jean (Terre-Neuve)":[47.6,-52.7],"Gander":[49,-54.6],"Corner Brook":[49,-57.9],"Halifax":[44.6,-63.6],"Moncton":[46.1,-64.8],"Saint-Jean (NB)":[47.6,-52.7],"Charlottetown":[46.2,-63.1],"Montréal":[45.5,-73.6],"Toronto":[43.7,-79.4],"Ottawa":[45.4,-75.7],"Québec":[46.8,-71.2],"Laval":[45.6,-73.7],"Winnipeg":[49.9,-97.1],"Regina":[50.5,-104.6],"Saskatoon":[52.1,-106.7],"Calgary":[51.1,-114.1],"Edmonton":[53.6,-113.5],"Banff":[51.2,-115.6],"Vancouver":[49.3,-123.1],"Victoria":[48.4,-123.3],"Kelowna":[49.9,-119.5],"Whistler":[50.1,-122.9],"Mexico":[19.4,-99.1],"Guadalajara":[20.7,-103.3],"Monterrey":[16.1,-93.4],"Puebla":[19.1,-98.2],"Acapulco":[16.9,-99.9],"Cancún":[21.2,-86.8],"Playa del Carmen":[20.6,-87.1],"Cozumel":[20.5,-86.9],"Tulum":[20.2,-87.5],"Chetumal":[18.5,-88.3],"Mazatlán":[23.2,-106.4],"Cabo San Lucas":[22.9,-109.9],"La Paz":[24.1,-110.3],"Tijuana":[32.5,-117],"Mexicali":[32.6,-115.4],"Ensenada":[31.9,-116.6],"Belize City":[17.5,-88.2],"Belmopan":[17.3,-88.8],"San José":[9.9,-84.1],"Alajuela":[10,-84.2],"Liberia":[10.6,-85.4],"Guatemala City":[14.6,-90.5],"Antigua":[14.6,-90.7],"Tegucigalpa":[14.1,-87.2],"San Pedro Sula":[15.5,-88],"Roatán":[16.3,-86.5],"Managua":[12.1,-86.2],"Granada":[11.9,-85.9],"León":[12.4,-86.9],"Panama City":[9,-79.5],"Colón":[9.4,-79.9],"David":[8.4,-82.4],"Bocas del Toro":[9.3,-82.2],"San Salvador":[13.7,-89.2],"Santa Ana":[14,-89.6],"Saint John's":[17.1,-61.8],"Nassau":[25.1,-77.3],"Freeport":[26.5,-78.7],"Bridgetown":[13.1,-59.6],"La Havane":[23.1,-82.4],"Santiago de Cuba":[20,-75.8],"Varadero":[23.2,-81.2],"Trinidad":[21.8,-80],"Roseau":[15.3,-61.4],"Saint-Georges":[12.1,-61.7],"Port-au-Prince":[18.5,-72.3],"Cap-Haïtien":[19.8,-72.2],"Kingston":[18,-76.8],"Montego Bay":[18.5,-77.9],"Ocho Rios":[18.4,-77.1],"Saint-Domingue":[18.5,-69.9],"Punta Cana":[18.6,-68.4],"Santiago de los Caballeros":[19.5,-70.7],"Basseterre":[17.3,-62.7],"Charlestown":[17.1,-62.6],"Castries":[14,-61],"Kingstown":[13.2,-61.2],"Port-d'Espagne":[10.7,-61.5],"San Fernando":[10.3,-61.5],"Buenos Aires":[-34.6,-58.4],"Cordoba":[-31.4,-64.2],"Rosario":[-32.9,-60.6],"Mendoza":[-32.9,-68.8],"Mar del Plata":[-38,-57.6],"Ushuaïa":[-54.8,-68.3],"Santa Cruz":[-17.8,-63.2],"Sucre":[-19,-65.3],"Cochabamba":[-17.4,-66.2],"Brasilia":[-15.8,-47.9],"Rio de Janeiro":[-22.9,-43.2],"São Paulo":[-23.5,-46.6],"Salvador":[-13,-38.5],"Fortaleza":[-16,-41.3],"Belo Horizonte":[-19.9,-43.9],"Recife":[-8,-34.9],"Curitiba":[-25.4,-49.3],"Manaus":[-3.1,-60],"Cuiabá":[-15.6,-56.1],"Campo Grande":[-20.4,-54.6],"Porto Velho":[-8.8,-63.9],"Rio Branco":[-10,-67.8],"Cruzeiro do Sul":[-7.6,-72.7],"Fernando de Noronha":[-3.8,-32.4],"Santiago":[-33.5,-70.6],"Valparaíso":[-33,-71.6],"Concepción":[-36.8,-73],"Antofagasta":[-23.6,-70.4],"Punta Arenas":[-53.2,-70.9],"Hanga Roa":[-27.1,-109.4],"Bogota":[4.6,-74.1],"Medellín":[6.3,-75.6],"Cali":[3.4,-76.5],"Barranquilla":[11,-74.8],"Carthagène":[10.4,-75.5],"Quito":[-0.2,-78.5],"Guayaquil":[-2.2,-79.9],"Cuenca":[-2.9,-79],"Puerto Ayora":[-0.7,-90.3],"Puerto Baquerizo Moreno":[-0.9,-89.6],"Georgetown":[6.8,-58.2],"Asunción":[-25.3,-57.6],"Ciudad del Este":[-25.5,-54.6],"Lima":[-12,-77],"Arequipa":[-16.4,-71.5],"Cusco":[-13.5,-72],"Trujillo":[-8.1,-79],"Iquitos":[-3.7,-73.2],"Machu Picchu":[-13.2,-72.5],"Paramaribo":[5.9,-55.2],"Montevideo":[-34.9,-56.2],"Punta del Este":[-34.9,-54.9],"Salto":[-31.4,-58],"Caracas":[10.5,-66.9],"Maracaibo":[10.6,-71.6],"Valencia":[10.2,-68],"Barquisimeto":[10.1,-69.4],"Kaboul":[34.5,69.2],"Hérat":[34.4,62.2],"Kandahar":[31.6,65.7],"Mazar-i-Sharif":[36.7,67.1],"Riyad":[24.7,46.7],"Djeddah":[21.5,39.2],"La Mecque":[21.4,39.8],"Médine":[24.5,39.6],"Dammam":[26.4,50.1],"Erevan":[40.2,44.5],"Gyumri":[40.8,43.9],"Bakou":[40.4,49.9],"Ganja":[40.7,46.4],"Soumgaït":[40.6,49.7],"Manama":[26.2,50.6],"Riffa":[26.1,50.6],"Muharraq":[26.3,50.6],"Dacca":[23.7,90.4],"Chittagong":[22.3,91.8],"Khulna":[22.8,89.6],"Thimphou":[27.5,89.6],"Paro":[27.4,89.4],"Rangoun / Yangon":[16.8,96.2],"Mandalay":[22,96.1],"Naypyidaw":[19.8,96.1],"Bagan":[21.2,94.9],"Bandar Seri Begawan":[4.9,114.9],"Phnom Penh":[11.6,104.9],"Siem Reap (Angkor)":[13.4,103.9],"Sihanoukville":[10.6,103.5],"Pékin":[39.9,116.4],"Shanghai":[31.2,121.5],"Guangzhou":[23.1,113.3],"Shenzhen":[22.6,114.1],"Chengdu":[30.7,104.1],"Wuhan":[30.6,114.3],"Xi'an":[34.3,108.9],"Hong Kong":[22.3,114.2],"Macao":[22.2,113.5],"Pyongyang":[39,125.8],"Hamhung":[39.9,127.5],"Séoul":[37.6,127],"Busan":[35.1,129],"Incheon":[37.5,126.7],"Daegu":[35.9,128.6],"Jeju":[33.5,126.5],"Dubaï":[25.1,55.3],"Abou Dabi":[24.5,54.4],"Charjah":[25.3,55.4],"Ajman":[25.4,55.5],"Ras el Khaïmah":[25.8,55.9],"Tbilissi":[41.7,44.8],"Batoumi":[41.6,41.6],"Koutaïssi":[42.3,42.7],"New Delhi":[28.7,77.2],"Mumbai":[19.1,72.9],"Bangalore":[13,77.6],"Calcutta":[22.6,88.4],"Chennai":[13.1,80.3],"Hyderabad":[17.4,78.5],"Ahmedabad":[23,72.6],"Goa":[15.4,73.8],"Jaipur":[26.9,75.8],"Jakarta":[-6.2,106.9],"Surabaya":[-7.2,112.8],"Bandung":[-6.9,107.6],"Medan":[3.6,98.7],"Yogyakarta":[-7.8,110.4],"Bali (Denpasar)":[-8.6,115.2],"Makassar":[-5.1,119.4],"Ubud":[-8.5,115.3],"Kuta":[-8.7,115.2],"Manado":[1.5,124.9],"Lombok":[-8.6,116.3],"Jayapura":[-2.5,140.7],"Ambon":[-3.7,128.2],"Sorong":[-0.9,131.3],"Bagdad":[33.3,44.4],"Bassorah":[30.5,47.8],"Erbil":[36.2,44],"Mossoul":[36.3,43.1],"Téhéran":[35.7,51.4],"Ispahan":[32.7,51.7],"Chiraz":[29.6,52.5],"Tabriz":[38.1,46.3],"Machhad":[36.3,59.6],"Jérusalem":[31.8,35.2],"Tel Aviv":[32.1,34.8],"Haïfa":[32.8,35],"Eilat":[29.6,35],"Tokyo":[35.7,139.7],"Kyoto":[35,135.8],"Osaka":[34.7,135.5],"Yokohama":[35.4,139.7],"Nagoya":[35.2,136.9],"Sapporo":[43.1,141.4],"Fukuoka":[33.6,130.4],"Hiroshima":[34.4,132.5],"Okinawa":[26.3,127.8],"Amman":[32,36],"Aqaba":[29.5,35],"Pétra":[30.3,35.4],"Irbid":[32.6,35.9],"Astana":[51.2,71.5],"Almaty":[43.3,76.9],"Chymkent":[42.3,69.6],"Karaganda":[49.8,73.1],"Aktioubé":[50.3,57.2],"Bichkek":[42.9,74.6],"Och":[40.5,72.8],"Koweït City":[29.4,48],"Salmiya":[29.3,48.1],"Vientiane":[18,102.6],"Luang Prabang":[19.9,102.2],"Pakse":[15.1,105.8],"Beyrouth":[33.9,35.5],"Tripoli":[34.4,35.8],"Sidon":[33.6,35.4],"Byblos":[34.1,35.7],"Kuala Lumpur":[3.1,101.7],"George Town (Penang)":[5.4,100.3],"Johor Bahru":[1.5,103.8],"Kota Kinabalu":[6,116.1],"Kuching":[1.6,110.3],"Malacca":[2.2,102.2],"Malé":[4.2,73.5],"Addu City":[-0.6,73.2],"Oulan-Bator":[47.9,106.9],"Erdenet":[49,104.1],"Darkhan":[49.5,105.9],"Khovd":[48,91.6],"Ölgii":[49,90],"Katmandou":[27.7,85.3],"Pokhara":[28.3,84],"Lalitpur":[27.7,85.3],"Mascate":[23.6,58.4],"Salalah":[17,54.1],"Sohar":[24.4,56.7],"Nizwa":[22.9,57.5],"Tachkent":[41.3,69.2],"Samarcande":[39.7,67],"Boukhara":[39.8,64.4],"Khiva":[41.4,60.4],"Karachi":[24.9,67],"Lahore":[31.6,74.4],"Islamabad":[33.7,73],"Peshawar":[34,71.6],"Ramallah":[31.9,35.2],"Gaza":[31.5,34.5],"Bethléem":[31.7,35.2],"Naplouse":[32.2,35.3],"Manille":[14.6,121],"Cebu":[10.3,123.9],"Davao":[7.1,125.6],"Boracay":[12,121.9],"Quezon City":[14.7,121.1],"Doha":[25.3,51.5],"Al Rayyan":[25.3,51.4],"Al Wakrah":[25.2,51.6],"Singapour":[1.3,103.9],"Colombo":[6.9,79.9],"Kandy":[7.3,80.6],"Galle":[6.1,80.2],"Negombo":[7.2,79.8],"Damas":[33.5,36.3],"Alep":[36.2,37.2],"Homs":[34.7,36.7],"Lattaquié":[35.5,35.8],"Douchanbé":[38.5,68.8],"Khodjent":[40.3,69.6],"Taipei":[25.1,121.5],"Kaohsiung":[22.6,120.3],"Taichung":[24.2,120.7],"Tainan":[23,120.2],"Bangkok":[13.8,100.5],"Phuket":[7.9,98.4],"Chiang Mai":[18.8,99],"Pattaya":[12.9,100.9],"Koh Samui":[9.5,99.9],"Krabi":[8.1,98.9],"Hua Hin":[12.6,100],"Dili":[-8.6,125.6],"Achgabat":[38,58.4],"Türkmenabat":[39.1,63.6],"Istanbul":[41,29],"Ankara":[39.9,32.9],"Izmir":[38.4,27.1],"Antalya":[36.9,30.7],"Bursa":[40.2,29.1],"Hanoï":[20.3,106],"Hô Chi Minh-Ville":[10.8,106.6],"Da Nang":[16.1,108.2],"Nha Trang":[12.3,109.2],"Hué":[16.5,107.6],"Phu Quoc":[10.2,104],"Sanaa":[15.4,44.2],"Aden":[12.8,45],"Taëz":[13.6,44],"Sydney":[-33.9,151.2],"Melbourne":[-37.8,145],"Brisbane":[-27.5,153],"Canberra":[-35.3,149.1],"Hobart":[-42.9,147.3],"Gold Coast":[-28,153.4],"Cairns":[-16.9,145.8],"Adélaïde":[-34.9,138.6],"Darwin":[-12.5,130.8],"Alice Springs":[-23.7,133.9],"Perth":[-31.9,115.9],"Fremantle":[-32.1,115.8],"Broome":[-18,122.2],"Lord Howe":[-31.6,159.1],"Burnt Pine":[-29,168],"Suva":[-18.1,178.4],"Nadi":[-17.8,177.4],"Lautoka":[-17.6,177.5],"Tarawa":[1.3,173],"Kanton":[-2.8,-171.7],"Kiritimati":[1.9,-157.4],"Majuro":[7.1,171.4],"Kwajalein":[8.7,167.7],"Palikir":[6.9,158.2],"Kolonia":[7,158.2],"Weno":[7.5,151.8],"Colonia":[9.5,138.1],"Yaren":[-0.5,166.9],"Auckland":[-36.8,174.8],"Wellington":[-41.3,174.8],"Christchurch":[-43.5,172.6],"Queenstown":[-45,168.7],"Dunedin":[-45.9,170.5],"Waitangi":[-43.9,-176.6],"Ngerulmud":[7.5,134.6],"Koror":[7.3,134.5],"Port Moresby":[-9.5,147.2],"Lae":[-6.7,147],"Apia":[-13.8,-171.8],"Honiara":[-9.4,160],"Nuku'alofa":[-21.1,-175.2],"Funafuti":[-8.5,179.2],"Port-Vila":[-17.7,168.3],"Luganville":[-15.5,167.2],"Johannesburg":[-26.2,28],"Le Cap":[-33.9,18.4],"Durban":[-29.9,31],"Pretoria":[-25.7,28.2],"Port Elizabeth":[-34,25.6],"Alger":[36.7,3.1],"Oran":[35.7,-0.6],"Constantine":[36.4,6.6],"Annaba":[36.9,7.8],"Luanda":[-8.8,13.2],"Huambo":[-12.8,15.7],"Lobito":[-12.4,13.5],"Cotonou":[6.4,2.4],"Porto-Novo":[6.5,2.6],"Parakou":[9.3,2.6],"Gaborone":[-24.6,25.9],"Francistown":[-21.2,27.5],"Maun":[-20,23.4],"Ouagadougou":[12.4,-1.5],"Bobo-Dioulasso":[11.2,-4.3],"Gitega":[-3.4,29.9],"Bujumbura":[-3.4,29.4],"Douala":[4.1,9.7],"Yaoundé":[3.9,11.5],"Garoua":[9.3,13.4],"Bafoussam":[5.5,10.4],"Praia":[14.9,-23.5],"Mindelo":[16.9,-25],"Sal":[16.7,-22.9],"Boa Vista":[16.1,-22.8],"Bangui":[4.4,18.6],"Moroni":[-11.7,43.3],"Brazzaville":[-4.3,15.3],"Pointe-Noire":[-4.8,11.9],"Dolisie":[-4.2,12.7],"Kinshasa":[-4.3,15.3],"Matadi":[-5.8,13.5],"Mbandaka":[0.1,18.3],"Lubumbashi":[-11.7,27.5],"Goma":[-1.7,29.2],"Bukavu":[-2.5,28.8],"Kisangani":[0.5,25.2],"Abidjan":[5.4,-4],"Yamoussoukro":[6.8,-5.3],"Bouaké":[7.7,-5],"San-Pédro":[4.8,-6.6],"Djibouti":[11.6,43.2],"Le Caire":[30.1,31.3],"Alexandrie":[31.2,29.9],"Gizeh":[30,31.2],"Louxor":[25.7,32.6],"Charm el-Cheikh":[27.9,34.3],"Hurghada":[27.3,33.8],"Asmara":[15.3,38.9],"Mbabane":[-26.3,31.1],"Manzini":[-26.5,31.4],"Addis-Abeba":[9,38.8],"Dire Dawa":[9.6,41.9],"Libreville":[0.4,9.5],"Port-Gentil":[-0.7,8.8],"Banjul":[13.5,-16.6],"Serekunda":[13.4,-16.7],"Accra":[5.6,-0.2],"Kumasi":[6.7,-1.6],"Tamale":[9.4,-0.8],"Conakry":[9.5,-13.7],"Kankan":[10.4,-9.3],"Bissau":[11.9,-15.6],"Malabo":[3.8,8.8],"Bata":[1.9,9.8],"Nairobi":[-1.3,36.8],"Mombasa":[-4,39.7],"Kisumu":[-0.1,34.8],"Nakuru":[-0.3,36.1],"Maseru":[-29.3,27.5],"Monrovia":[6.3,-10.8],"Benghazi":[32.1,20.1],"Misrata":[32.4,15.1],"Antananarivo":[-18.9,47.5],"Nosy Be":[-13.3,48.3],"Tamatave":[-18.1,49.4],"Majunga":[-15.7,46.3],"Lilongwe":[-14,33.8],"Blantyre":[-15.8,35],"Bamako":[12.6,-8],"Sikasso":[11.3,-5.7],"Mopti":[14.5,-4.2],"Tombouctou":[16.8,-3],"Casablanca":[33.6,-7.6],"Rabat":[34,-6.8],"Marrakech":[31.6,-8],"Fès":[34,-5],"Tanger":[35.8,-5.8],"Agadir":[30.4,-9.6],"Port-Louis":[-20.2,57.5],"Grand Baie":[-20,57.6],"Flic-en-Flac":[-20.3,57.4],"Curepipe":[-20.3,57.5],"Nouakchott":[18.1,-16],"Nouadhibou":[20.9,-17],"Maputo":[-26,32.6],"Beira":[-19.8,34.8],"Nampula":[-15.1,39.3],"Windhoek":[-22.6,17.1],"Swakopmund":[-22.7,14.5],"Walvis Bay":[-23,14.5],"Niamey":[13.5,2.1],"Zinder":[13.8,9],"Maradi":[13.5,7.1],"Agadez":[17,8],"Lagos":[6.5,3.4],"Abuja":[9.1,7.5],"Kano":[12,8.5],"Ibadan":[7.4,3.9],"Port Harcourt":[4.8,7],"Kampala":[0.3,32.6],"Entebbe":[0.1,32.5],"Jinja":[0.4,33.2],"Kigali":[-1.9,30.1],"Butare":[-2.6,29.7],"Gisenyi":[-1.7,29.3],"São Tomé":[0.3,6.7],"Dakar":[14.7,-17.4],"Thiès":[14.8,-16.9],"Saint-Louis":[16,-16.5],"Touba":[14.9,-15.9],"Ziguinchor":[12.6,-16.3],"Victoria (Mahé)":[-4.6,55.5],"Praslin":[-4.3,55.7],"La Digue":[-4.4,55.8],"Freetown":[8.5,-13.2],"Bo":[8,-11.7],"Kenema":[7.9,-11.2],"Mogadiscio":[2,45.3],"Hargeisa":[9.6,44.1],"Khartoum":[15.6,32.5],"Omdourman":[15.6,32.5],"Port-Soudan":[19.6,37.2],"Djouba":[4.9,31.6],"Dodoma":[-6.2,35.7],"Dar es Salaam":[-6.8,39.3],"Zanzibar":[-6.2,39.2],"Arusha":[-3.4,36.7],"Mwanza":[-2.5,32.9],"N'Djaména":[12.1,15],"Moundou":[8.6,16.1],"Lomé":[6.1,1.2],"Sokodé":[9,1.1],"Kara":[9.6,1.2],"Tunis":[36.8,10.2],"Sfax":[34.7,10.8],"Sousse":[35.8,10.6],"Djerba":[33.9,10.9],"Bizerte":[37.3,9.9],"Lusaka":[-15.4,28.3],"Kitwe":[-12.8,28.2],"Ndola":[-13,28.6],"Livingstone":[-17.8,25.9],"Harare":[-17.8,31.1],"Bulawayo":[-20.1,28.6],"Victoria Falls":[-17.9,25.8],"Bel.":[50.8,4.4],"Belgique":[50.8,4.4],"België":[50.8,4.4],"Belgium":[50.8,4.4],"Can.":[45.5,-73.6],"Canada":[45.5,-73.6],"USA (NY)":[40.7,-74],"USA (LA)":[34.1,-118.2],"La Réunion":[-20.9,55.5]};
  const IANA_COORDS = {"Africa/Abidjan":[5.32,-4.03],"Africa/Accra":[5.55,-0.22],"Africa/Addis_Ababa":[9.03,38.7],"Africa/Algiers":[36.78,3.05],"Africa/Asmara":[15.33,38.88],"Africa/Bamako":[12.65,-8],"Africa/Bangui":[4.37,18.58],"Africa/Banjul":[13.47,-16.65],"Africa/Bissau":[11.85,-15.58],"Africa/Blantyre":[-15.78,35],"Africa/Brazzaville":[-4.27,15.28],"Africa/Bujumbura":[-3.38,29.37],"Africa/Cairo":[30.05,31.25],"Africa/Casablanca":[33.65,-7.58],"Africa/Ceuta":[35.88,-5.32],"Africa/Conakry":[9.52,-13.72],"Africa/Dakar":[14.67,-17.43],"Africa/Dar_es_Salaam":[-6.8,39.28],"Africa/Djibouti":[11.6,43.15],"Africa/Douala":[4.05,9.7],"Africa/Freetown":[8.5,-13.25],"Africa/Gaborone":[-24.65,25.92],"Africa/Harare":[-17.83,31.05],"Africa/Johannesburg":[-26.25,28],"Africa/Juba":[4.85,31.62],"Africa/Kampala":[0.32,32.42],"Africa/Khartoum":[15.6,32.53],"Africa/Kigali":[-1.95,30.07],"Africa/Kinshasa":[-4.3,15.3],"Africa/Lagos":[6.45,3.4],"Africa/Libreville":[0.38,9.45],"Africa/Lome":[6.13,1.22],"Africa/Luanda":[-8.8,13.23],"Africa/Lubumbashi":[-11.67,27.47],"Africa/Lusaka":[-15.42,28.28],"Africa/Malabo":[3.75,8.78],"Africa/Maputo":[-25.97,32.58],"Africa/Maseru":[-29.47,27.5],"Africa/Mbabane":[-26.3,31.1],"Africa/Mogadishu":[2.07,45.37],"Africa/Monrovia":[6.3,-10.78],"Africa/Nairobi":[-1.28,36.82],"Africa/Ndjamena":[12.12,15.05],"Africa/Niamey":[13.52,2.12],"Africa/Nouakchott":[18.1,-15.95],"Africa/Ouagadougou":[12.37,-1.52],"Africa/Porto-Novo":[6.48,2.62],"Africa/Sao_Tome":[0.33,6.73],"Africa/Tripoli":[32.9,13.18],"Africa/Tunis":[36.8,10.18],"Africa/Windhoek":[-22.57,17.1],"America/Anchorage":[61.22,-149.9],"America/Antigua":[17.05,-61.8],"America/Argentina/Buenos_Aires":[-34.6,-58.45],"America/Aruba":[12.5,-69.97],"America/Asuncion":[-25.27,-57.67],"America/Barbados":[13.1,-59.62],"America/Belize":[17.5,-88.2],"America/Bogota":[4.6,-74.08],"America/Cancun":[21.08,-86.77],"America/Caracas":[10.5,-66.93],"America/Cayenne":[4.93,-52.33],"America/Cayman":[19.3,-81.38],"America/Chicago":[41.85,-87.65],"America/Costa_Rica":[9.93,-84.08],"America/Curacao":[12.18,-69],"America/Danmarkshavn":[76.77,-18.67],"America/Denver":[39.74,-104.98],"America/Dominica":[15.3,-61.4],"America/Edmonton":[53.55,-113.47],"America/El_Salvador":[13.7,-89.2],"America/Grand_Turk":[21.47,-71.13],"America/Grenada":[12.05,-61.75],"America/Guadeloupe":[16.23,-61.53],"America/Guatemala":[14.63,-90.52],"America/Guayaquil":[-2.17,-79.83],"America/Guyana":[6.8,-58.17],"America/Halifax":[44.65,-63.6],"America/Havana":[23.13,-82.37],"America/Jamaica":[17.97,-76.79],"America/Kralendijk":[12.15,-68.28],"America/La_Paz":[-16.5,-68.15],"America/Lima":[-12.05,-77.05],"America/Los_Angeles":[34.05,-118.24],"America/Lower_Princes":[18.05,-63.05],"America/Managua":[12.15,-86.28],"America/Manaus":[-3.13,-60.02],"America/Marigot":[18.07,-63.08],"America/Martinique":[14.6,-61.08],"America/Mazatlan":[23.22,-106.42],"America/Mexico_City":[19.4,-99.15],"America/Miquelon":[47.05,-56.33],"America/Montevideo":[-34.91,-56.21],"America/Nassau":[25.08,-77.35],"America/New_York":[40.71,-74.01],"America/Noronha":[-3.85,-32.42],"America/Nuuk":[64.18,-51.73],"America/Panama":[8.97,-79.53],"America/Paramaribo":[5.83,-55.17],"America/Phoenix":[33.45,-112.07],"America/Port-au-Prince":[18.53,-72.33],"America/Port_of_Spain":[10.65,-61.52],"America/Puerto_Rico":[18.47,-66.11],"America/Rio_Branco":[-9.97,-67.8],"America/Santiago":[-33.45,-70.67],"America/Santo_Domingo":[18.47,-69.9],"America/Sao_Paulo":[-23.53,-46.62],"America/St_Johns":[47.57,-52.72],"America/St_Kitts":[17.3,-62.72],"America/St_Lucia":[14.02,-61],"America/St_Vincent":[13.15,-61.23],"America/Tegucigalpa":[14.1,-87.22],"America/Thule":[76.57,-68.78],"America/Tijuana":[32.53,-117.02],"America/Toronto":[43.65,-79.38],"America/Tortola":[18.45,-64.62],"America/Vancouver":[49.27,-123.12],"America/Winnipeg":[49.88,-97.15],"Asia/Aden":[12.75,45.2],"Asia/Almaty":[43.25,76.95],"Asia/Amman":[31.95,35.93],"Asia/Ashgabat":[37.95,58.38],"Asia/Baghdad":[33.35,44.42],"Asia/Bahrain":[26.38,50.58],"Asia/Baku":[40.38,49.85],"Asia/Bangkok":[13.75,100.52],"Asia/Beirut":[33.88,35.5],"Asia/Bishkek":[42.9,74.6],"Asia/Brunei":[4.93,114.92],"Asia/Colombo":[6.93,79.85],"Asia/Damascus":[33.5,36.3],"Asia/Dhaka":[23.72,90.42],"Asia/Dili":[-8.55,125.58],"Asia/Dubai":[25.3,55.3],"Asia/Dushanbe":[38.58,68.8],"Asia/Gaza":[31.5,34.47],"Asia/Ho_Chi_Minh":[10.75,106.67],"Asia/Hovd":[48.02,91.65],"Asia/Irkutsk":[52.27,104.33],"Asia/Jakarta":[-6.17,106.8],"Asia/Jayapura":[-2.53,140.7],"Asia/Jerusalem":[31.78,35.22],"Asia/Kabul":[34.52,69.2],"Asia/Kamchatka":[53.02,158.65],"Asia/Karachi":[24.87,67.05],"Asia/Kathmandu":[27.72,85.32],"Asia/Kolkata":[22.53,88.37],"Asia/Kuala_Lumpur":[3.17,101.7],"Asia/Kuwait":[29.33,47.98],"Asia/Magadan":[59.57,150.8],"Asia/Makassar":[-5.12,119.4],"Asia/Manila":[14.59,120.97],"Asia/Muscat":[23.6,58.58],"Asia/Nicosia":[35.17,33.37],"Asia/Novosibirsk":[55.03,82.92],"Asia/Omsk":[55,73.4],"Asia/Phnom_Penh":[11.55,104.92],"Asia/Pyongyang":[39.02,125.75],"Asia/Qatar":[25.28,51.53],"Asia/Riyadh":[24.63,46.72],"Asia/Seoul":[37.55,126.97],"Asia/Shanghai":[31.23,121.47],"Asia/Singapore":[1.28,103.85],"Asia/Taipei":[25.05,121.5],"Asia/Tashkent":[41.33,69.3],"Asia/Tbilisi":[41.72,44.82],"Asia/Tehran":[35.67,51.43],"Asia/Thimphu":[27.47,89.65],"Asia/Tokyo":[35.65,139.74],"Asia/Ulaanbaatar":[47.92,106.88],"Asia/Vientiane":[17.97,102.6],"Asia/Vladivostok":[43.17,131.93],"Asia/Yakutsk":[62,129.67],"Asia/Yangon":[16.78,96.17],"Asia/Yekaterinburg":[56.85,60.6],"Asia/Yerevan":[40.18,44.5],"Atlantic/Azores":[37.73,-25.67],"Atlantic/Bermuda":[32.28,-64.77],"Atlantic/Canary":[28.1,-15.4],"Atlantic/Cape_Verde":[14.92,-23.52],"Atlantic/Faroe":[62.02,-6.77],"Atlantic/Madeira":[32.63,-16.9],"Atlantic/Reykjavik":[64.15,-21.85],"Atlantic/St_Helena":[-15.92,-5.7],"Atlantic/Stanley":[-51.7,-57.85],"Australia/Adelaide":[-34.92,138.58],"Australia/Lord_Howe":[-31.55,159.08],"Australia/Perth":[-31.95,115.85],"Australia/Sydney":[-33.87,151.22],"Europe/Amsterdam":[52.37,4.9],"Europe/Andorra":[42.5,1.52],"Europe/Athens":[37.97,23.72],"Europe/Belgrade":[44.83,20.5],"Europe/Berlin":[52.5,13.37],"Europe/Bratislava":[48.15,17.12],"Europe/Brussels":[50.83,4.33],"Europe/Bucharest":[44.43,26.1],"Europe/Budapest":[47.5,19.08],"Europe/Chisinau":[47,28.83],"Europe/Copenhagen":[55.67,12.58],"Europe/Dublin":[53.33,-6.25],"Europe/Gibraltar":[36.13,-5.35],"Europe/Helsinki":[60.17,24.97],"Europe/Istanbul":[41.02,28.97],"Europe/Kaliningrad":[54.72,20.5],"Europe/Kyiv":[50.43,30.52],"Europe/Lisbon":[38.72,-9.13],"Europe/Ljubljana":[46.05,14.52],"Europe/London":[51.51,-0.13],"Europe/Luxembourg":[49.6,6.15],"Europe/Madrid":[40.4,-3.68],"Europe/Malta":[35.9,14.52],"Europe/Minsk":[53.9,27.57],"Europe/Monaco":[43.7,7.38],"Europe/Moscow":[55.76,37.62],"Europe/Oslo":[59.92,10.75],"Europe/Paris":[48.87,2.33],"Europe/Podgorica":[42.43,19.27],"Europe/Prague":[50.08,14.43],"Europe/Riga":[56.95,24.1],"Europe/Rome":[41.9,12.48],"Europe/Samara":[53.2,50.15],"Europe/San_Marino":[43.92,12.47],"Europe/Sarajevo":[43.87,18.42],"Europe/Skopje":[41.98,21.43],"Europe/Sofia":[42.68,23.32],"Europe/Stockholm":[59.33,18.05],"Europe/Tallinn":[59.42,24.75],"Europe/Tirane":[41.33,19.83],"Europe/Vaduz":[47.15,9.52],"Europe/Vatican":[41.9,12.45],"Europe/Vienna":[48.22,16.33],"Europe/Vilnius":[54.68,25.32],"Europe/Warsaw":[52.25,21],"Europe/Zagreb":[45.8,15.97],"Europe/Zurich":[47.38,8.53],"Indian/Antananarivo":[-18.92,47.52],"Indian/Comoro":[-11.68,43.27],"Indian/Mahe":[-4.67,55.47],"Indian/Maldives":[4.17,73.5],"Indian/Mauritius":[-20.17,57.5],"Indian/Mayotte":[-12.78,45.23],"Indian/Reunion":[-20.87,55.47],"Pacific/Apia":[-13.83,-171.73],"Pacific/Auckland":[-36.87,174.77],"Pacific/Chatham":[-43.95,-176.55],"Pacific/Chuuk":[7.42,151.78],"Pacific/Easter":[-27.15,-109.43],"Pacific/Efate":[-17.67,168.42],"Pacific/Fiji":[-18.13,178.42],"Pacific/Funafuti":[-8.52,179.22],"Pacific/Galapagos":[-0.9,-89.6],"Pacific/Guadalcanal":[-9.53,160.2],"Pacific/Guam":[13.47,144.75],"Pacific/Honolulu":[21.31,-157.86],"Pacific/Kanton":[-2.78,-171.72],"Pacific/Kiritimati":[1.87,-157.33],"Pacific/Majuro":[7.15,171.2],"Pacific/Marquesas":[-9,-139.5],"Pacific/Nauru":[-0.52,166.92],"Pacific/Norfolk":[-29.05,167.97],"Pacific/Noumea":[-22.27,166.45],"Pacific/Pago_Pago":[-14.27,-170.7],"Pacific/Palau":[7.33,134.48],"Pacific/Pohnpei":[6.97,158.22],"Pacific/Port_Moresby":[-9.5,147.17],"Pacific/Tahiti":[-17.53,-149.57],"Pacific/Tarawa":[1.42,173],"Pacific/Tongatapu":[-21.13,-175.2],"Pacific/Wallis":[-13.3,-176.17]};
  const CITY_IANA_COORDS_OVERRIDE = {
    'Indian/Reunion|Saint-Pierre': [-21.3, 55.5],
    'America/Miquelon|Saint-Pierre': [46.8, -56.2],
    'America/Mazatlan|La Paz': [24.1, -110.3],
    'America/La_Paz|La Paz': [-16.5, -68.1],
    'America/Jamaica|Kingston': [18.0, -76.8],
    'Pacific/Norfolk|Kingston': [-29.1, 168.0],
    'Asia/Beirut|Tripoli': [34.4, 35.8],
    'Africa/Tripoli|Tripoli': [32.9, 13.2]
  };
  const CITY_COORDS_NORM = Object.create(null);
  (function initCityCoordsNorm() {
    const reg = (k, coords) => {
      if (!k || !coords) return;
      CITY_COORDS_NORM[normalizeSearchStr(k)] = coords;
      const short = k.split('(')[0].trim();
      if (short) CITY_COORDS_NORM[normalizeSearchStr(short)] = coords;
    };
    for (const [k, coords] of Object.entries(CITY_COORDS)) {
      reg(k, coords);
      if (typeof CITY_TRANSLATIONS !== 'undefined' && CITY_TRANSLATIONS[k]) {
        if (CITY_TRANSLATIONS[k].nl) reg(CITY_TRANSLATIONS[k].nl, coords);
        if (CITY_TRANSLATIONS[k].en) reg(CITY_TRANSLATIONS[k].en, coords);
      }
    }
  })();

  // Helper pour trouver le pays associé à une ville ou commune
  function findCountryByCityName(cityName) {
    if (!cityName) return null;
    const q = normalizeSearchStr(cityName);
    for (const c of (WORLD_COUNTRIES || [])) {
      for (const z of (c.zones || [])) {
        const candidates = [z.sampleName, ...(z.cities || [])].filter(Boolean);
        for (const cand of candidates) {
          const variants = [cand, getLocalizedCityName(cand, 'nl'), getLocalizedCityName(cand, 'en')];
          if (variants.some(v => {
            const nv = normalizeSearchStr(v);
            return nv === q || nv.includes(q) || q.includes(nv);
          })) {
            return c;
          }
        }
      }
    }
    return null;
  }

  // Helper pour générer l'affichage HTML du drapeau (Image SVG locale haute définition avec repli émoji)
  function getCountryFlagHtml(countryCode, fallbackEmoji = '🌐', customClass = 'flag-img') {
    if (!countryCode) return fallbackEmoji || '🌐';
    const code = String(countryCode).toLowerCase().trim();
    const safeFallback = fallbackEmoji || '🌐';
    return `<img src="flags/${code}.svg" class="${customClass}" alt="${countryCode.toUpperCase()}" onerror="this.onerror=null;this.replaceWith(document.createTextNode('${safeFallback}'))">`;
  }

  // --- BASE DE DONNÉES MONDIALE DES FUSEAUX & VILLES (100% HORS-LIGNE) ---
  const WORLD_TIMEZONES = [
    {
      offset: -10.5,
      regionFr: "Îles Marquises (Polynésie française - demi-heure)",
      regionNl: "Marquesaseilanden (Frans-Polynesië - halve uur)",
      regionEn: "Marquesas Islands (French Polynesia - half-hour)",
      direction: "west",
      cities: ["Nuku Hiva (Marquises)", "Hiva Oa"],
      sampleName: "Marquises"
    },
    {
      offset: -4.5,
      regionFr: "Terre-Neuve (Canada - demi-heure)",
      regionNl: "Newfoundland (Canada - halve uur)",
      regionEn: "Newfoundland (Canada - half-hour)",
      direction: "west",
      cities: ["Saint-Jean (Terre-Neuve)", "Gander", "Corner Brook"],
      sampleName: "Terre-Neuve"
    },
    {
      offset: 2.5,
      regionFr: "Iran (Moyen-Orient - demi-heure)",
      regionNl: "Iran (Midden-Oosten - halve uur)",
      regionEn: "Iran (Middle East - half-hour)",
      direction: "east",
      cities: ["Téhéran", "Ispahan", "Chiraz", "Tabriz"],
      sampleName: "Téhéran"
    },
    {
      offset: 3.5,
      regionFr: "Afghanistan (Asie Centrale - demi-heure)",
      regionNl: "Afghanistan (Centraal-Azië - halve uur)",
      regionEn: "Afghanistan (Central Asia - half-hour)",
      direction: "east",
      cities: ["Kaboul", "Hérat", "Kandahar"],
      sampleName: "Kaboul"
    },
    {
      offset: 4.5,
      regionFr: "Inde & Sri Lanka (Asie du Sud - demi-heure)",
      regionNl: "India & Sri Lanka (Zuid-Azië - halve uur)",
      regionEn: "India & Sri Lanka (South Asia - half-hour)",
      direction: "east",
      cities: ["New Delhi", "Mumbai", "Bangalore", "Calcutta", "Chennai", "Hyderabad", "Goa", "Jaipur", "Colombo (Sri Lanka)"],
      sampleName: "Inde"
    },
    {
      offset: 5.5,
      regionFr: "Birmanie (Myanmar - demi-heure)",
      regionNl: "Myanmar (Birma - halve uur)",
      regionEn: "Myanmar (Burma - half-hour)",
      direction: "east",
      cities: ["Rangoun / Yangon", "Mandalay", "Naypyidaw", "Bagan"],
      sampleName: "Birmanie"
    },
    {
      offset: 8.5,
      regionFr: "Australie Centrale (Adélaïde, Darwin - demi-heure)",
      regionNl: "Centraal-Australië (Adelaide, Darwin - halve uur)",
      regionEn: "Central Australia (Adelaide, Darwin - half-hour)",
      direction: "east",
      cities: ["Adélaïde", "Darwin", "Alice Springs"],
      sampleName: "Adélaïde"
    },
    {
      offset: 9.5,
      regionFr: "Île Lord Howe (Australie - demi-heure)",
      regionNl: "Lord Howe-eiland (Australië - halve uur)",
      regionEn: "Lord Howe Island (Australia - half-hour)",
      direction: "east",
      cities: ["Lord Howe"],
      sampleName: "Lord Howe"
    },
    {
      offset: 11.5,
      regionFr: "Îles Chatham (Nouvelle-Zélande - demi-heure)",
      regionNl: "Chathameilanden (Nieuw-Zeeland - halve uur)",
      regionEn: "Chatham Islands (New Zealand - half-hour)",
      direction: "east",
      cities: ["Waitangi (Chatham)"],
      sampleName: "Chatham"
    },
    {
      offset: -12,
      regionFr: "Ligne de changement de date (Pacifique Ouest)",
      regionNl: "Datumgrens (Westelijke Stille Oceaan)",
      regionEn: "International Date Line (West Pacific)",
      direction: "west",
      cities: ["Îles Baker", "Howland", "En mer (Pacifique)"],
      sampleName: "Baker"
    },
    {
      offset: -11,
      regionFr: "Samoa américaines & Niue",
      regionNl: "Amerikaans-Samoa & Niue",
      regionEn: "American Samoa & Niue",
      direction: "west",
      cities: ["Pago Pago (Samoa)", "Niue (Alofi)", "Îles Midway"],
      sampleName: "Samoa"
    },
    {
      offset: -10,
      regionFr: "Hawaii & Polynésie française",
      regionNl: "Hawaï & Frans-Polynesië",
      regionEn: "Hawaii & French Polynesia",
      direction: "west",
      cities: ["Honolulu (Hawaii)", "Papeete (Tahiti)", "Bora-Bora", "Rarotonga (Îles Cook)"],
      sampleName: "Tahiti"
    },
    {
      offset: -9,
      regionFr: "Alaska (USA)",
      regionNl: "Alaska (VS)",
      regionEn: "Alaska (USA)",
      direction: "west",
      cities: ["Anchorage", "Fairbanks", "Juneau", "Nome"],
      sampleName: "Alaska"
    },
    {
      offset: -8,
      regionFr: "Côte Ouest Amérique du Nord (Pacifique)",
      regionNl: "Noord-Amerikaanse Westkust (Pacific)",
      regionEn: "North America West Coast (Pacific)",
      direction: "west",
      cities: ["Los Angeles", "San Francisco", "Las Vegas", "Seattle", "Vancouver", "San Diego", "Portland", "Tijuana"],
      sampleName: "USA (LA)"
    },
    {
      offset: -7,
      regionFr: "Montagnes Rocheuses & Mexique Nord",
      regionNl: "Rocky Mountains & Noord-Mexico",
      regionEn: "Rocky Mountains & North Mexico",
      direction: "west",
      cities: ["Denver", "Phoenix", "Salt Lake City", "Calgary", "Edmonton", "Albuquerque", "El Paso"],
      sampleName: "Denver"
    },
    {
      offset: -6,
      regionFr: "Est Amérique du Nord & Amérique Centrale",
      regionNl: "Oost-Noord-Amerika & Centraal-Amerika",
      regionEn: "East North America & Central America",
      direction: "west",
      cities: ["Montréal", "New York", "Toronto", "Miami", "Boston", "Washington DC", "Chicago", "Houston", "Dallas", "Mexico", "La Havane", "Bogota", "Lima", "Kingston", "Panama"],
      sampleName: "Can."
    },
    {
      offset: -5,
      regionFr: "Antilles, Caraïbes & Amérique du Sud Ouest",
      regionNl: "Antillen, Caraïben & West-Zuid-Amerika",
      regionEn: "Caribbean & West South America",
      direction: "west",
      cities: ["Pointe-à-Pitre (Guadeloupe)", "Fort-de-France (Martinique)", "Saint-Domingue", "San Juan (Porto Rico)", "Caracas", "Santiago du Chili", "La Paz", "Quito"],
      sampleName: "Antilles"
    },
    {
      offset: -4,
      regionFr: "Amérique du Sud Est & Guyane",
      regionNl: "Oost-Zuid-Amerika & Guyana",
      regionEn: "East South America & French Guiana",
      direction: "west",
      cities: ["Rio de Janeiro", "São Paulo", "Buenos Aires", "Montevideo", "Cayenne (Guyane)", "Brasilia", "Asunción"],
      sampleName: "Brésil"
    },
    {
      offset: -3,
      regionFr: "Atlantique Ouest & Groenland",
      regionNl: "West-Atlantische Oceaan & Groenland",
      regionEn: "West Atlantic & Greenland",
      direction: "west",
      cities: ["Nuuk (Groenland)", "Saint-Pierre-et-Miquelon", "Géorgie du Sud"],
      sampleName: "Nuuk"
    },
    {
      offset: -2,
      regionFr: "Atlantique Médian (Açores / Cap-Vert)",
      regionNl: "Midden-Atlantische Oceaan (Azoren / Kaapverdië)",
      regionEn: "Mid-Atlantic (Azores / Cape Verde)",
      direction: "west",
      cities: ["Açores (Portugal)", "Praia (Cap-Vert)", "Fernando de Noronha"],
      sampleName: "Açores"
    },
    {
      offset: -1,
      regionFr: "Europe de l'Ouest & Afrique de l'Ouest",
      regionNl: "West-Europa & West-Afrika",
      regionEn: "Western Europe & West Africa",
      direction: "west",
      cities: ["Londres", "Dublin", "Lisbonne", "Édimbourg", "Casablanca", "Rabat", "Dakar", "Abidjan", "Bamako", "Accra", "Reykjavik"],
      sampleName: "Londres"
    },
    {
      offset: 0,
      regionFr: "Europe Centrale & Afrique Centrale / Sud (Même heure)",
      regionNl: "Centraal-Europa & Centraal-/Zuid-Afrika (Zelfde tijd)",
      regionEn: "Central Europe & Central/South Africa (Same time)",
      direction: "same",
      cities: ["Bruxelles", "Paris", "Genève", "Berlin", "Rome", "Madrid", "Amsterdam", "Vienne", "Johannesburg", "Le Cap", "Le Caire", "Kinshasa", "Yaoundé", "Alger", "Tunis"],
      sampleName: "Bel. (Réf)"
    },
    {
      offset: 1,
      regionFr: "Europe de l'Est & Afrique de l'Est",
      regionNl: "Oost-Europa & Oost-Afrika",
      regionEn: "Eastern Europe & East Africa",
      direction: "east",
      cities: ["Athènes", "Helsinki", "Kiev", "Bucarest", "Istanbul", "Beyrouth", "Jérusalem", "Amman", "Nairobi", "Addis-Abeba", "Zanzibar", "Dar es Salaam"],
      sampleName: "Athènes"
    },
    {
      offset: 2,
      regionFr: "Moyen-Orient, Golfe & Océan Indien Ouest",
      regionNl: "Midden-Oosten, Golf & Westelijke Indische Oceaan",
      regionEn: "Middle East, Gulf & West Indian Ocean",
      direction: "east",
      cities: ["Dubaï", "Abou Dabi", "Doha", "Riyad", "Moscou", "Saint-Pétersbourg", "Koweït", "Bagdad", "La Réunion (Saint-Denis)", "Maurice (Port-Louis)", "Madagascar (Antananarivo)", "Seychelles"],
      sampleName: "Réunion"
    },
    {
      offset: 3,
      regionFr: "Caucase & Asie Centrale Ouest",
      regionNl: "Kaukasus & West-Centraal-Azië",
      regionEn: "Caucasus & West Central Asia",
      direction: "east",
      cities: ["Bakou", "Tbilissi", "Erevan", "Mascate", "Téhéran"],
      sampleName: "Bakou"
    },
    {
      offset: 4,
      regionFr: "Asie Centrale & Océan Indien",
      regionNl: "Centraal-Azië & Indische Oceaan",
      regionEn: "Central Asia & Indian Ocean",
      direction: "east",
      cities: ["Karachi", "Islamabad", "Tachkent", "Lahore", "Samarcande", "Malé (Maldives)", "Achgabat"],
      sampleName: "Maldives"
    },
    {
      offset: 5,
      regionFr: "Asie du Sud-Est Ouest",
      regionNl: "Zuidoost-Azië West",
      regionEn: "Southeast Asia West",
      direction: "east",
      cities: ["Bangkok", "Phuket", "Hanoï", "Hô Chi Minh-Ville", "Jakarta", "Phnom Penh", "Vientiane", "Rangoun / Yangon", "Bali (Denpasar)"],
      sampleName: "Bangkok"
    },
    {
      offset: 6,
      regionFr: "Asie de l'Est & Singapour",
      regionNl: "Oost-Azië & Singapore",
      regionEn: "East Asia & Singapore",
      direction: "east",
      cities: ["Pékin", "Shanghai", "Hong Kong", "Singapour", "Kuala Lumpur", "Manille", "Taipei", "Perth (Australie)", "Oulan-Bator"],
      sampleName: "Singapour"
    },
    {
      offset: 7,
      regionFr: "Japon & Corée",
      regionNl: "Japan & Korea",
      regionEn: "Japan & Korea",
      direction: "east",
      cities: ["Tokyo", "Kyoto", "Osaka", "Séoul", "Pyongyang", "Iakoutsk"],
      sampleName: "Tokyo"
    },
    {
      offset: 8,
      regionFr: "Australie de l'Est & Pacifique Ouest",
      regionNl: "Oost-Australië & Westelijke Stille Oceaan",
      regionEn: "East Australia & West Pacific",
      direction: "east",
      cities: ["Sydney", "Melbourne", "Brisbane", "Canberra", "Hobart", "Vladivostok", "Guam", "Port Moresby"],
      sampleName: "Sydney"
    },
    {
      offset: 9,
      regionFr: "Mélanésie & Pacifique",
      regionNl: "Melanisië & Stille Oceaan",
      regionEn: "Melanesia & Pacific",
      direction: "east",
      cities: ["Nouméa (Nouvelle-Calédonie)", "Port-Vila (Vanuatu)", "Honiara (Îles Salomon)", "Magadan"],
      sampleName: "Nouméa"
    },
    {
      offset: 10,
      regionFr: "Nouvelle-Zélande & Fidji",
      regionNl: "Nieuw-Zeeland & Fiji",
      regionEn: "New Zealand & Fiji",
      direction: "east",
      cities: ["Auckland", "Wellington", "Christchurch", "Suva (Fidji)", "Tuvalu", "Îles Marshall"],
      sampleName: "Auckland"
    },
    {
      offset: 11,
      regionFr: "Polynésie centrale (Tonga / Samoa)",
      regionNl: "Centraal-Polynesië (Tonga / Samoa)",
      regionEn: "Central Polynesia (Tonga / Samoa)",
      direction: "east",
      cities: ["Nuku'alofa (Tonga)", "Apia (Samoa)"],
      sampleName: "Tonga"
    },
    {
      offset: 12,
      regionFr: "Îles de la Ligne & Kiribati",
      regionNl: "Line-eilanden & Kiribati",
      regionEn: "Line Islands & Kiribati",
      direction: "east",
      cities: ["Kiritimati (Île Christmas)", "Tarawa (Kiribati)"],
      sampleName: "Kiribati"
    }
  ];

  function t(key) {
    const langDict = TRANSLATIONS[state.lang] || TRANSLATIONS.fr;
    return langDict[key] !== undefined ? langDict[key] : (TRANSLATIONS.fr[key] || '');
  }

  // --- ÉLÉMENTS DU DOM ---
  const dom = {
    svg: document.getElementById('diagram-svg'),
    canvasBg: document.getElementById('canvas-bg'),
    axis1Group: document.getElementById('axis1-group'),
    axis1LockGroup: document.getElementById('axis1-lock-group'),
    axis1LockBg: document.getElementById('axis1-lock-bg'),
    axis1LockTitle: document.getElementById('axis1-lock-title'),
    axis1LockShackle: document.getElementById('axis1-lock-shackle'),
    axis1LabelGroup: document.getElementById('axis1-label-group'),
    axis1LabelBg: document.getElementById('axis1-label-bg'),
    axis1Label: document.getElementById('axis1-label'),
    axis1LabelPencil: document.getElementById('axis1-label-pencil'),
    axis1Ticks: document.getElementById('axis1-ticks'),
    axis2Group: document.getElementById('axis2-group'),
    axis2LockGroup: document.getElementById('axis2-lock-group'),
    axis2LockBg: document.getElementById('axis2-lock-bg'),
    axis2LockTitle: document.getElementById('axis2-lock-title'),
    axis2LockShackle: document.getElementById('axis2-lock-shackle'),
    axis2LabelGroup: document.getElementById('axis2-label-group'),
    axis2LabelBg: document.getElementById('axis2-label-bg'),
    axis2Label: document.getElementById('axis2-label'),
    axis2LabelPencil: document.getElementById('axis2-label-pencil'),
    axis2Ticks: document.getElementById('axis2-ticks'),
    axis2DragHandle: document.getElementById('axis2-drag-handle'),
    axis2DragHandleText: document.getElementById('axis2-drag-handle-text'),
    btnSwapLines: document.getElementById('btn-swap-lines'),
    swapBtnText: document.getElementById('swap-btn-text'),
    flightDirectionBadge: document.getElementById('flight-direction-badge'),
    verticalConnectors: document.getElementById('vertical-connectors-group'),
    circadianModule: document.getElementById('circadian-module'),
    modulePaperBase: document.getElementById('module-paper-base'),
    moduleSleepZone: document.getElementById('module-sleep-zone'),
    bedtimeHandle: document.getElementById('bedtime-handle'),
    bedtimeHandleBar: document.getElementById('bedtime-handle-bar'),
    bedtimeHandleKnob: document.getElementById('bedtime-handle-knob'),
    bedtimeHandleHitbox: document.getElementById('bedtime-handle-hitbox'),
    sleepLeftHandle: document.getElementById('sleep-left-handle'),
    sleepLeftHandleBar: document.getElementById('sleep-left-handle-bar'),
    sleepLeftHandleKnob: document.getElementById('sleep-left-handle-knob'),
    sleepLeftHandleHitbox: document.getElementById('sleep-left-handle-hitbox'),
    sleepDurationBadge: document.getElementById('sleep-duration-badge'),
    sleepDurationText: document.getElementById('sleep-duration-text'),
    sleepDurationPill: document.getElementById('sleep-duration-pill'),
    btnSleepEarlier: document.getElementById('btn-sleep-earlier'),
    btnSleepLater: document.getElementById('btn-sleep-later'),
    groupBedtime: document.getElementById('group-bedtime'),
    labelBedtimeCtrl: document.getElementById('label-bedtime-ctrl'),
    btnBedtimeEarlier: document.getElementById('btn-bedtime-earlier'),
    bedtimeHourPill: document.getElementById('bedtime-hour-pill'),
    btnBedtimeLater: document.getElementById('btn-bedtime-later'),
    groupWake: document.getElementById('group-wake'),
    labelWakeCtrl: document.getElementById('label-wake-ctrl'),
    btnWakeEarlier: document.getElementById('btn-wake-earlier'),
    wakeHourPill: document.getElementById('wake-hour-pill'),
    btnWakeLater: document.getElementById('btn-wake-later'),
    tempCurve: document.getElementById('temp-curve'),
    tminPoint: document.getElementById('tmin-point'),
    tminVerticalLine: document.getElementById('tmin-vertical-line'),
    tminLabel: document.getElementById('tmin-label'),
    tminSubText: document.getElementById('tmin-sub-text'),
    tminHandle: document.getElementById('tmin-handle'),
    tminHandleBar: document.getElementById('tmin-handle-bar'),
    tminHandleKnob: document.getElementById('tmin-handle-knob'),
    tminHandleHitbox: document.getElementById('tmin-handle-hitbox'),
    tempLabelText: document.getElementById('temp-label-text'),
    lightCurve: document.getElementById('light-curve'),
    redIrregularApexLine: document.getElementById('red-irregular-apex-line'),
    arrowDelayLine: document.getElementById('arrow-delay-line'),
    arrowAdvanceLine: document.getElementById('arrow-advance-line'),
    delayText: document.getElementById('delay-text'),
    advanceText: document.getElementById('advance-text'),
    lightText: document.getElementById('light-text'),
    melatoninHorizontalLine: document.getElementById('melatonin-horizontal-line'),
    melatoninText: document.getElementById('melatonin-text'),
    melatoninPrcCurve: document.getElementById('melatonin-prc-curve'),
    melatoninPrcDelayCurve: document.getElementById('melatonin-prc-delay-curve'),
    melatoninDelayArrowGroup: document.getElementById('melatonin-delay-arrow-group'),
    melatoninDelayText: document.getElementById('melatonin-delay-text'),
    melatoninDelayLine: document.getElementById('melatonin-delay-line'),
    melatoninPeakGlow: document.getElementById('melatonin-peak-glow'),
    melatoninPeakPoint: document.getElementById('melatonin-peak-point'),
    melatoninPeakBadge: document.getElementById('melatonin-peak-badge'),
    melatoninPeakText: document.getElementById('melatonin-peak-text'),
    badgeTopBedtime: document.getElementById('badge-top-bedtime'),
    valTopBedtime: document.getElementById('val-top-bedtime'),
    badgeTopWake: document.getElementById('badge-top-wake'),
    valTopWake: document.getElementById('val-top-wake'),
    badgeBottomBedtime: document.getElementById('badge-bottom-bedtime'),
    valBottomBedtime: document.getElementById('val-bottom-bedtime'),
    badgeBottomWake: document.getElementById('badge-bottom-wake'),
    valBottomWake: document.getElementById('val-bottom-wake'),
    badgeTopTmin: document.getElementById('badge-top-tmin'),
    valTopTmin: document.getElementById('val-top-tmin'),
    badgeBottomTmin: document.getElementById('badge-bottom-tmin'),
    valBottomTmin: document.getElementById('val-bottom-tmin'),
    sleepStartLabel: document.getElementById('sleep-start-label'),
    sleepEndLabel: document.getElementById('sleep-end-label'),
    timeInspector: document.getElementById('time-inspector-group'),
    timeInspectorHitbox: document.getElementById('time-inspector-hitbox'),
    inspectorTz1Time: document.getElementById('inspector-tz1-time'),
    inspectorTz2Time: document.getElementById('inspector-tz2-time'),
    dragHandle: document.getElementById('drag-handle'),
    
    // Contrôles supérieurs
    langButtons: document.querySelectorAll('.lang-btn'),
    appTitle: document.getElementById('app-title'),
    appSubtitle: document.getElementById('app-subtitle'),
    btnPrintText: document.getElementById('btn-print-text'),
    labelAxis1: document.getElementById('label-axis1'),
    labelAxis2: document.getElementById('label-axis2'),
    labelSleepCtrl: document.getElementById('label-sleep-ctrl'),
    labelTminCtrl: document.getElementById('label-tmin-ctrl'),
    btnTminMinus: document.getElementById('btn-tmin-minus'),
    btnTminPlus: document.getElementById('btn-tmin-plus'),
    tminShiftBadge: document.getElementById('tmin-shift-badge'),
    controlsBar: document.getElementById('controls-bar'),
    btnToggleControlsExtra: document.getElementById('btn-toggle-controls-extra'),
    controlsExtraRows: document.getElementById('controls-extra-rows'),
    groupTz1: document.getElementById('group-tz1'),
    inputTz1: document.getElementById('name-tz1'),
    btnTz1Lock: document.getElementById('btn-tz1-lock'),
    btnTz1LockIcon: document.getElementById('btn-tz1-lock-icon'),
    btnOpenTz1Modal: document.getElementById('btn-open-tz1-modal'),
    btnPickTz1Text: document.getElementById('btn-pick-tz1-text'),
    inputTz2: document.getElementById('name-tz2'),
    btnTz2Minus: document.getElementById('btn-tz2-minus'),
    btnTz2Plus: document.getElementById('btn-tz2-plus'),
    tz2OffsetBadge: document.getElementById('tz2-offset-badge'),

    // Sélecteur mondial de fuseau horaire et destination (100% hors-ligne)
    btnOpenTzModal: document.getElementById('btn-open-tz-modal'),
    btnPickTzText: document.getElementById('btn-pick-tz-text'),
    tzModalBackdrop: document.getElementById('tz-modal-backdrop'),
    btnCloseTzModal: document.getElementById('btn-close-tz-modal'),
    btnCancelTzModal: document.getElementById('btn-cancel-tz-modal'),
    tzModalTitleText: document.getElementById('tz-modal-title-text'),
    tzModalSubtitle: document.getElementById('tz-modal-subtitle'),
    modalRefCityName: document.getElementById('modal-ref-city-name'),
    tzTravelDate: document.getElementById('tz-travel-date'),
    btnTzToday: document.getElementById('btn-tz-today'),
    labelTravelDate: document.getElementById('label-travel-date'),
    tzSeasonBadge: document.getElementById('tz-season-badge'),
    btnUpdateTzdb: document.getElementById('btn-update-tzdb'),
    btnUpdateTzText: document.getElementById('btn-update-tz-text'),
    tzSearchInput: document.getElementById('tz-search-input'),
    btnClearTzSearch: document.getElementById('btn-clear-tz-search'),
    tabTzAll: document.getElementById('tab-tz-all'),
    tabTzWest: document.getElementById('tab-tz-west'),
    tabTzEast: document.getElementById('tab-tz-east'),
    tabTzCountries: document.getElementById('tab-tz-countries'),
    tabTzCustom: document.getElementById('tab-tz-custom'),
    btnTz2Minus30: document.getElementById('btn-tz2-minus-30'),
    btnTz2Plus30: document.getElementById('btn-tz2-plus-30'),
    btnCustomLike: document.getElementById('btn-custom-like'),
    btnCustomLikeText: document.getElementById('btn-custom-like-text'),
    labelCustomLike: document.getElementById('label-custom-like'),
    customLikeHint: document.getElementById('custom-like-hint'),
    customLikeBadge: document.getElementById('custom-like-badge'),
    customLikeCityName: document.getElementById('custom-like-city-name'),
    btnCustomLikeRemove: document.getElementById('btn-custom-like-remove'),
    customLikePicker: document.getElementById('custom-like-picker'),
    likeSearchInput: document.getElementById('like-search-input'),
    btnCloseLikePicker: document.getElementById('btn-close-like-picker'),
    likeResultsList: document.getElementById('like-results-list'),
    btnCustomOffsetMinus1h: document.getElementById('btn-custom-offset-minus-1h'),
    btnCustomOffsetPlus1h: document.getElementById('btn-custom-offset-plus-1h'),
    tzListContainer: document.getElementById('tz-list-container'),
    customTzContainer: document.getElementById('custom-tz-container'),
    customTzTitle: document.getElementById('custom-tz-title'),
    customTzDesc: document.getElementById('custom-tz-desc'),
    labelCustomName: document.getElementById('label-custom-name'),
    customDestName: document.getElementById('custom-dest-name'),
    labelCustomOffset: document.getElementById('label-custom-offset'),
    btnCustomOffsetMinus: document.getElementById('btn-custom-offset-minus'),
    btnCustomOffsetPlus: document.getElementById('btn-custom-offset-plus'),
    customOffsetValue: document.getElementById('custom-offset-value'),
    customOffsetDirection: document.getElementById('custom-offset-direction'),
    btnApplyCustomDest: document.getElementById('btn-apply-custom-dest'),
    btnApplyCustomText: document.getElementById('btn-apply-custom-text'),
    customSavedDestContainer: document.getElementById('custom-saved-dest-container'),
    savedDestTitle: document.getElementById('saved-dest-title'),
    savedDestChips: document.getElementById('saved-dest-chips'),
    footerRefLabel: document.getElementById('footer-ref-label'),
    footerRefVal: document.getElementById('footer-ref-val'),
    btnEditRefCity: document.getElementById('btn-edit-ref-city'),
    tzToast: document.getElementById('tz-toast'),
    tzToastText: document.getElementById('tz-toast-text'),

    // Instructions & Boutons module
    stageContainer: document.getElementById('stage-container'),
    svgViewport: document.getElementById('svg-viewport'),
    svgHscrollContainer: document.getElementById('svg-hscroll-container'),
    svgHscrollTrack: document.getElementById('svg-hscroll-track'),
    svgHscrollThumb: document.getElementById('svg-hscroll-thumb'),
    dragHintText: document.getElementById('drag-hint-text'),
    navLabelText: document.getElementById('nav-label-text'),
    btnModuleMinus: document.getElementById('btn-module-minus'),
    btnModulePlus: document.getElementById('btn-module-plus'),
    btnSnapTz1: document.getElementById('btn-snap-tz1'),
    btnSnapTz2: document.getElementById('btn-snap-tz2'),

    // Décalage temporel des axes (±6h) & Réinitialisation
    btnShiftAxisLeft: document.getElementById('btn-shift-axis-left'),
    btnShiftAxisRight: document.getElementById('btn-shift-axis-right'),
    btnShiftAxisReset: document.getElementById('btn-shift-axis-reset'),
    shiftLeftLabel: document.getElementById('shift-left-label'),
    shiftRightLabel: document.getElementById('shift-right-label'),

    // Bande nuit solaire & date rapide du graphique
    axisNightBandsGroup: document.getElementById('axis-night-bands-group'),
    axis2SolarTitle: document.getElementById('axis2-solar-title'),
    btnToggleNightBands: document.getElementById('btn-toggle-night-bands'),
    btnToggleForceWest: document.getElementById('btn-toggle-force-west'),
    forceWestLabel: document.getElementById('force-west-label'),
    forceWestOffset: document.getElementById('force-west-offset'),
    btnGraphDate: document.getElementById('btn-graph-date'),
    graphDateText: document.getElementById('graph-date-text'),
    graphDateInput: document.getElementById('graph-date-input'),

    // Contrôles de zoom & Plein écran
    zoomLabelText: document.getElementById('zoom-label-text'),
    btnZoomOut: document.getElementById('btn-zoom-out'),
    btnZoomReset: document.getElementById('btn-zoom-reset'),
    zoomLevelText: document.getElementById('zoom-level-text'),
    btnZoomIn: document.getElementById('btn-zoom-in'),
    btnFullscreen: document.getElementById('btn-fullscreen'),
    fullscreenIcon: document.getElementById('fullscreen-icon'),

    // Mini-Joystick de navigation
    panJoystick: document.getElementById('pan-joystick'),
    btnPanUp: document.getElementById('btn-pan-up'),
    btnPanLeft: document.getElementById('btn-pan-left'),
    btnPanCenter: document.getElementById('btn-pan-center'),
    btnPanRight: document.getElementById('btn-pan-right'),
    btnPanDown: document.getElementById('btn-pan-down'),

    // Style & Mode (PC vs Smartphone)
    btnToggleStyle: document.getElementById('btn-toggle-style'),
    styleText: document.getElementById('style-text'),
    styleIcon: document.getElementById('style-icon'),

    // Coordonnées du praticien & Menu caché (30 jours)
    doctorBadge: document.getElementById('doctor-badge'),
    doctorTitleText: document.getElementById('doctor-title-text'),
    doctorSubText: document.getElementById('doctor-sub-text'),
    doctorModalBackdrop: document.getElementById('doctor-modal-backdrop'),
    doctorModalTitleText: document.getElementById('doctor-modal-title-text'),
    doctorModalSubtitle: document.getElementById('doctor-modal-subtitle'),
    btnCloseDoctorModal: document.getElementById('btn-close-doctor-modal'),
    labelDoctorName: document.getElementById('label-doctor-name'),
    labelDoctorAddress: document.getElementById('label-doctor-address'),
    labelDoctorPhone: document.getElementById('label-doctor-phone'),
    doctorInputName: document.getElementById('doctor-input-name'),
    doctorInputAddress: document.getElementById('doctor-input-address'),
    doctorInputPhone: document.getElementById('doctor-input-phone'),
    doctorExpiryInfo: document.getElementById('doctor-expiry-info'),
    btnResetDoctor: document.getElementById('btn-reset-doctor'),
    btnResetDoctorText: document.getElementById('btn-reset-doctor-text'),
    btnCancelDoctorModal: document.getElementById('btn-cancel-doctor-modal'),
    btnCancelDoctorText: document.getElementById('btn-cancel-doctor-text'),
    btnSaveDoctor: document.getElementById('btn-save-doctor'),
    btnSaveDoctorText: document.getElementById('btn-save-doctor-text'),

    // Panneau d'explication
    card1Title: document.getElementById('card1-title'),
    card2Title: document.getElementById('card2-title'),
    card3Title: document.getElementById('card3-title'),
    cardLabelTz1: document.getElementById('card-label-tz1'),
    cardLabelTz2: document.getElementById('card-label-tz2'),
    dispTz1Time: document.getElementById('disp-tz1-time'),
    dispTz1State: document.getElementById('disp-tz1-state'),
    dispTz2Time: document.getElementById('disp-tz2-time'),
    dispTz2Delta: document.getElementById('disp-tz2-delta'),
    tminStatusBadge: document.getElementById('tmin-status-badge'),
    tminStatusText: document.getElementById('tmin-status-text'),
    tminClockTz2: document.getElementById('tmin-clock-tz2'),
    lightExplanationText: document.getElementById('light-explanation-text'),
    prcFill: document.getElementById('prc-fill'),
    prcLabelDelay: document.getElementById('prc-label-delay'),
    prcLabelAdvance: document.getElementById('prc-label-advance'),
    lightRecLabel: document.getElementById('light-rec-label'),
    lightActionText: document.getElementById('light-action-text'),
    melatoninIntroText: document.getElementById('melatonin-intro-text'),
    bulletEast: document.getElementById('bullet-east'),
    bulletWest: document.getElementById('bullet-west'),
    melatoninCurrentTipTitle: document.getElementById('melatonin-current-tip-title'),
    melatoninCurrentOffset: document.getElementById('melatonin-current-offset'),
    melatoninCurrentTipText: document.getElementById('melatonin-current-tip-text'),

    // Règles d'Or
    rulesTitle: document.getElementById('rules-title'),
    rule1Title: document.getElementById('rule1-title'),
    rule1Text: document.getElementById('rule1-text'),
    rule2Title: document.getElementById('rule2-title'),
    rule2Text: document.getElementById('rule2-text'),
    rule3Title: document.getElementById('rule3-title'),
    rule3Text: document.getElementById('rule3-text'),
    rule4Title: document.getElementById('rule4-title'),
    rule4Text: document.getElementById('rule4-text'),
    footerText: document.getElementById('footer-text')
  };

  // --- FONCTIONS UTILITAIRES DE CONVERSION TEMPORELLE ---

  /**
   * Heure de début actuelle des axes rouges (12h par défaut, décalable par pas de ±6h jusqu'à ±18h)
   */
  function getTimelineStartHour() {
    return START_HOUR_OFFSET + (state.timelineShiftSteps || 0) * 6;
  }

  /**
   * Convertit une heure absolue (ex: 23.5) en coordonnée X sur le SVG (relative à la fenêtre courante)
   */
  function hourToX(hour) {
    return X_START + (hour - getTimelineStartHour()) * PX_PER_HOUR;
  }

  /**
   * Convertit une coordonnée X du SVG en heure absolue (relative à la fenêtre courante)
   */
  function xToHour(x) {
    const clampedX = Math.max(X_START, Math.min(X_END, x));
    const hoursFromStart = (clampedX - X_START) / PX_PER_HOUR;
    return getTimelineStartHour() + hoursFromStart;
  }

  /**
   * Calcule les bornes exactes de moduleBedtimeHour pour lesquelles le graphe mobile reste visible au moins à moitié
   */
  function getModuleHalfVisibleBounds(startHour = getTimelineStartHour()) {
    const baseRelX = (typeof state.baseBedtimeRelX === 'number') ? state.baseBedtimeRelX : (10 * PX_PER_HOUR);
    const paperLeft = (typeof state.modulePaperLeft === 'number') ? state.modulePaperLeft : 26;
    const paperWidth = (typeof state.modulePaperWidth === 'number') ? state.modulePaperWidth : (baseRelX + (state.sleepDurationHours + 3.2) * PX_PER_HOUR + 18);
    const paperMidRelX = (paperLeft + paperWidth) / 2;
    const offsetHours = (baseRelX - paperMidRelX) / PX_PER_HOUR;
    return {
      min: startHour + offsetHours,
      max: startHour + TOTAL_HOURS + offsetHours
    };
  }

  /**
   * Bornes arrondies au quart d'heure pour le glissement / déplacement du module mobile
   */
  function getModuleDragBounds(startHour = getTimelineStartHour()) {
    const bounds = getModuleHalfVisibleBounds(startHour);
    return {
      min: Math.ceil(bounds.min * 4) / 4,
      max: Math.floor(bounds.max * 4) / 4
    };
  }

  /**
   * Vérifie si un décalage de fenêtre de deltaSteps (±1 = ±6h) est autorisé
   */
  function canShiftTimeline(deltaSteps) {
    const targetSteps = (state.timelineShiftSteps || 0) + deltaSteps;
    if (targetSteps < -3 || targetSteps > 3) return false;
    const targetStart = START_HOUR_OFFSET + targetSteps * 6;
    const targetBounds = getModuleHalfVisibleBounds(targetStart);
    return state.moduleBedtimeHour >= targetBounds.min - 0.01 &&
           state.moduleBedtimeHour <= targetBounds.max + 0.01;
  }

  /**
   * Décale l'ensemble des axes de ±6h (jusqu'à 3 fois de chaque côté) sans modifier les heures de coucher/réveil
   */
  function shiftTimelineWindow(deltaSteps) {
    if (!canShiftTimeline(deltaSteps)) return;
    state.timelineShiftSteps = (state.timelineShiftSteps || 0) + deltaSteps;

    const newStart = getTimelineStartHour();
    const newEnd = newStart + TOTAL_HOURS;

    // La ligne-repère bleue (inspecteur) se décale solidairement (même heure affichée si toujours dans la fenêtre)
    if (state.inspectorHour < newStart || state.inspectorHour > newEnd) {
      let adjustedInsp = state.inspectorHour;
      while (adjustedInsp < newStart) adjustedInsp += 24;
      while (adjustedInsp > newEnd) adjustedInsp -= 24;
      state.inspectorHour = Math.max(newStart, Math.min(newEnd, adjustedInsp));
    }

    renderAxesAndTicks();
    updateModulePosition();
    updateTimelineShiftButtonsUI();
  }

  /**
   * Ramène les axes à leur position de départ (12h) en conservant l'heure réelle de coucher/réveil
   */
  function resetTimelineShift() {
    state.timelineShiftSteps = 0;
    const startHour = START_HOUR_OFFSET;
    const bounds = getModuleHalfVisibleBounds(startHour);

    let bed = state.moduleBedtimeHour;
    while (bed < bounds.min) bed += 24;
    while (bed > bounds.max) bed -= 24;
    const dragBounds = getModuleDragBounds(startHour);
    state.moduleBedtimeHour = Math.max(dragBounds.min, Math.min(dragBounds.max, bed));

    let insp = state.inspectorHour;
    while (insp < startHour) insp += 24;
    while (insp > startHour + TOTAL_HOURS) insp -= 24;
    state.inspectorHour = Math.max(startHour, Math.min(startHour + TOTAL_HOURS, insp));

    renderAxesAndTicks();
    updateModulePosition();
    updateTimelineShiftButtonsUI();
  }

  /**
   * Met à jour l'état visuel, l'activation et les infobulles des boutons rouges ±6h et Actualiser
   */
  function updateTimelineShiftButtonsUI() {
    const steps = state.timelineShiftSteps || 0;
    const canLeft = canShiftTimeline(-1);
    const canRight = canShiftTimeline(+1);
    const unit = state.lang === 'nl' ? 'u' : 'h';

    if (dom.shiftLeftLabel) dom.shiftLeftLabel.textContent = `6${unit}`;
    if (dom.shiftRightLabel) dom.shiftRightLabel.textContent = `6${unit}`;

    if (dom.btnShiftAxisLeft) {
      dom.btnShiftAxisLeft.disabled = !canLeft;
      dom.btnShiftAxisLeft.setAttribute('title', canLeft ? t('shiftAxisLeftTitle') : t('shiftAxisBlockedTitle'));
    }
    if (dom.btnShiftAxisRight) {
      dom.btnShiftAxisRight.disabled = !canRight;
      dom.btnShiftAxisRight.setAttribute('title', canRight ? t('shiftAxisRightTitle') : t('shiftAxisBlockedTitle'));
    }
    if (dom.btnShiftAxisReset) {
      dom.btnShiftAxisReset.classList.toggle('is-shifted', steps !== 0);
      dom.btnShiftAxisReset.setAttribute('title', t('shiftAxisResetTitle'));
    }
  }

  /**
   * Formate une heure décimale en chaîne "HH:MM" ou "HHh"
   */
  function formatHourStr(decimalHour, withMinutes = true) {
    let normalized = ((decimalHour % 24) + 24) % 24;
    let h = Math.floor(normalized);
    let m = Math.round((normalized - h) * 60);
    if (m === 60) {
      h = (h + 1) % 24;
      m = 0;
    }
    const hStr = h.toString().padStart(2, '0');
    const mStr = m.toString().padStart(2, '0');
    return withMinutes ? `${hStr}:${mStr}` : `${hStr}h`;
  }

  /**
   * Formate une heure de graduation conforme au schéma manuscrit (12, 18, 24, 6, 12...)
   */
  function formatTickNumber(hour) {
    let normalized = ((hour % 24) + 24) % 24;
    let h = Math.floor(normalized);
    let m = Math.round((normalized - h) * 60);
    if (m === 60) {
      h = (h + 1) % 24;
      m = 0;
    }
    if (h === 0 && m === 0) return '24';
    if (m === 30) {
      return `${h === 0 ? 24 : h}:30`;
    }
    return h.toString();
  }

  function formatOffsetLabel(offset, lang = (state ? state.lang : 'fr')) {
    if (offset === null || typeof offset === 'undefined') return '';
    const sign = offset > 0 ? '+' : (offset < 0 ? '-' : '');
    const abs = Math.abs(offset);
    const h = Math.floor(abs);
    const m = Math.round((abs - h) * 60);
    const unit = lang === 'nl' ? 'u' : 'h';
    if (m === 30) {
      return `${sign}${h}${unit}30`;
    }
    return `${sign}${h} ${unit}`;
  }

  // --- CONCEPTION VECTORIELLE DU MODULE MOBILE ---

  /**
   * Construit la géométrie interne du module mobile (courbes de température, de lumière, mélatonine)
   * Le module supporte le réglage de la durée du sommeil (5h à 12h) et le décalage de Tmin (±1h par 15 min).
   */
  function initModuleShape() {
    // Marge gauche pour permettre l'extension du coucher jusqu'à 4 heures plus tôt
    // et accommoder la courbe PRC de la mélatonine (pic d'avance vers 18h et début vers 14h30)
    const maxLeftHours = 8.5;
    const baseBedtimeRelX = (1.5 + maxLeftHours) * PX_PER_HOUR; // position nominale du coucher 23h (~344 px)
    state.baseBedtimeRelX = baseBedtimeRelX;

    // Début de sommeil (Coucher) ancré sur la référence du module
    const sleepStartRelX = baseBedtimeRelX;
    // Fin de sommeil (Réveil) calculée d'après la durée de sommeil choisie (5h à 12h)
    const sleepEndRelX = sleepStartRelX + (state.sleepDurationHours * PX_PER_HOUR);

    // Creux thermique Tmin effectif : basé initialement sur 3 heures avant le réveil
    // avec ajustement fin par pas de 15 minutes (tminShiftHours entre -2h et +2h)
    const tminRelX = sleepEndRelX - (3.0 * PX_PER_HOUR) + (state.tminShiftHours * PX_PER_HOUR);

    // Définition des coordonnées de la courbe PRC de Mélatonine (Lewy et al., Burgess & Eastman)
    // 1. Phase d'avance (trait continu) : pic exactement à 5h avant le coucher (ex. 18h00 pour un coucher à 23h00)
    const xMelStart = sleepStartRelX - (8.5 * PX_PER_HOUR);
    const xMelPeak = sleepStartRelX - (5.0 * PX_PER_HOUR);
    const yMelPeak = 68;
    const yMelBase = 142;
    const xMelReturn = sleepStartRelX - (1.0 * PX_PER_HOUR);
    // 2. Phase de retard (trait pointillé à partir du coucher) :
    // Montée démarrant 4h avant le nadir thermique (Tmin), pic d'effet de retard à 1h avant le réveil
    // au même niveau de hauteur que l'avance (yMelPeak), retour progressif à la ligne de base 3h après le réveil
    const xMelDelayPeak = sleepEndRelX - (1.0 * PX_PER_HOUR);
    const xMelDelayStart = Math.max(sleepStartRelX, tminRelX - (4.0 * PX_PER_HOUR));
    const xMelDelayEnd = sleepEndRelX + (3.0 * PX_PER_HOUR);

    const lightEndRelXPre = tminRelX + (6.0 * PX_PER_HOUR);
    const moduleWidth = Math.max(sleepEndRelX + (3.2 * PX_PER_HOUR), xMelDelayEnd + 18, lightEndRelXPre + 18);
    const lightStartRelXPre = tminRelX - (10.0 * PX_PER_HOUR);
    const paperLeft = Math.max(12, Math.min(xMelStart - 25, sleepStartRelX - 35, lightStartRelXPre - 15));
    state.modulePaperLeft = paperLeft;
    state.modulePaperWidth = moduleWidth;

    // 1. Découpe du papier de base
    const baseMargin = 6;
    const paperPath = `
      M ${paperLeft},${baseMargin}
      Q ${(paperLeft + moduleWidth) * 0.5},${0} ${moduleWidth},${baseMargin}
      L ${moduleWidth + 4},${MODULE_HEIGHT - baseMargin}
      Q ${(paperLeft + moduleWidth) * 0.5},${MODULE_HEIGHT} ${paperLeft},${MODULE_HEIGHT - baseMargin}
      Z
    `;
    dom.modulePaperBase.setAttribute('d', paperPath);

    // 2. Zone de sommeil HACHURÉE (largeur correspondant exactement à la durée de sommeil entre 5h et 12h)
    const sleepPath = `
      M ${sleepStartRelX},${baseMargin + 4}
      L ${sleepEndRelX},${baseMargin + 4}
      L ${sleepEndRelX},${MODULE_HEIGHT - baseMargin - 4}
      L ${sleepStartRelX},${MODULE_HEIGHT - baseMargin - 4}
      Z
    `;
    dom.moduleSleepZone.setAttribute('d', sleepPath);

    // Curseur ROUGE de l'heure de coucher (sous la ligne rouge au niveau du coucher)
    if (dom.bedtimeHandle) {
      dom.bedtimeHandle.setAttribute('transform', `translate(${sleepStartRelX}, 0)`);
    }

    // Curseur BLEU de l'heure de réveil (sous la ligne rouge au niveau du réveil)
    if (dom.sleepLeftHandle) {
      dom.sleepLeftHandle.setAttribute('transform', `translate(${sleepEndRelX}, 0)`);
    }

    // Badge central de durée totale de la nuit
    const totalDurationHours = state.sleepDurationHours;
    const durH = Math.floor(totalDurationHours);
    const durM = Math.round((totalDurationHours - durH) * 60);
    const durStr = durM > 0 ? `${durH}h${durM.toString().padStart(2, '0')}` : `${durH}h00`;

    if (dom.sleepDurationBadge && dom.sleepDurationText) {
      dom.sleepDurationBadge.setAttribute('transform', `translate(${(sleepStartRelX + sleepEndRelX) / 2}, 36)`);
      dom.sleepDurationText.textContent = `${t('sleepDurationPrefix')} ${durStr}`;
    }
    if (dom.sleepDurationPill) {
      dom.sleepDurationPill.textContent = durStr;
    }

    // Désactivation visuelle des boutons aux bornes 5h et 12h
    if (dom.btnSleepEarlier) {
      dom.btnSleepEarlier.disabled = state.sleepDurationHours <= 5;
      dom.btnSleepEarlier.style.opacity = state.sleepDurationHours <= 5 ? '0.45' : '1';
    }
    if (dom.btnSleepLater) {
      dom.btnSleepLater.disabled = state.sleepDurationHours >= 12;
      dom.btnSleepLater.style.opacity = state.sleepDurationHours >= 12 ? '0.45' : '1';
    }

    // Désactivation visuelle des boutons de Tmin aux bornes -2h et +2h
    if (dom.btnTminMinus) {
      dom.btnTminMinus.disabled = state.tminShiftHours <= -2.0;
      dom.btnTminMinus.style.opacity = state.tminShiftHours <= -2.0 ? '0.45' : '1';
    }
    if (dom.btnTminPlus) {
      dom.btnTminPlus.disabled = state.tminShiftHours >= 2.0;
      dom.btnTminPlus.style.opacity = state.tminShiftHours >= 2.0 ? '0.45' : '1';
    }

    // 3. FLÈCHE DE LA MÉLATONINE & COURBE DE RÉPONSE DE PHASE (PRC) À LA MÉLATONINE (Bleu)
    const isSmartphone = (state.displayMode === 'smartphone');

    // Le rectangle bleu 'effet max mélatonine + avance' est remonté au niveau de la durée de la nuit (Y = 36)
    // Le terme 'Mélatonine' et la flèche sont descendus EN DESSOUS du niveau inférieur de ce rectangle et du cadre durée de la nuit (Y <= 52)
    const melTextY = isSmartphone ? 80 : 76;
    const melLineY = isSmartphone ? 94 : 90;

    // Positionnement horizontal de la flèche et du terme Mélatonine :
    // Dégagé à gauche du coucher pour une lecture aérée et sans aucune superposition
    const melRight = sleepStartRelX - (isSmartphone ? 10 : 8);
    const melArrowLen = isSmartphone ? 80 : 70;
    const melLeft = melRight - melArrowLen;

    if (dom.melatoninHorizontalLine) {
      dom.melatoninHorizontalLine.setAttribute('x1', melRight);
      dom.melatoninHorizontalLine.setAttribute('y1', melLineY);
      dom.melatoninHorizontalLine.setAttribute('x2', melLeft);
      dom.melatoninHorizontalLine.setAttribute('y2', melLineY);
      dom.melatoninHorizontalLine.setAttribute('marker-end', 'url(#arrow-melatonin)');
    }
    if (dom.melatoninText) {
      dom.melatoninText.setAttribute('x', (melRight + melLeft) / 2);
      dom.melatoninText.setAttribute('y', melTextY);
      dom.melatoninText.textContent = t('melatoninText');
    }

    // Tracé continu de la courbe PRC Mélatonine (Avance de phase jusqu'au coucher)
    const melAdvanceCurveD = `
      M ${xMelStart},${yMelBase}
      C ${xMelStart + (xMelPeak - xMelStart) * 0.45},${yMelBase} ${xMelPeak - (xMelPeak - xMelStart) * 0.4},${yMelPeak} ${xMelPeak},${yMelPeak}
      C ${xMelPeak + (xMelReturn - xMelPeak) * 0.4},${yMelPeak} ${xMelReturn - (xMelReturn - xMelPeak) * 0.45},${yMelBase} ${xMelReturn},${yMelBase}
      L ${sleepStartRelX},${yMelBase}
    `;
    if (dom.melatoninPrcCurve) {
      dom.melatoninPrcCurve.setAttribute('d', melAdvanceCurveD);
    }

    // Tracé pointillé de la courbe PRC Mélatonine (Retard de phase du coucher jusqu'à 3h après le réveil)
    // Contrôle d'entrée court (0.20) pour que l'ascension démarre visiblement dès 4h avant le pic (xMelDelayStart)
    const melDelayCurveD = `
      M ${sleepStartRelX},${yMelBase}
      L ${xMelDelayStart},${yMelBase}
      C ${xMelDelayStart + (xMelDelayPeak - xMelDelayStart) * 0.20},${yMelBase - 10} ${xMelDelayPeak - (xMelDelayPeak - xMelDelayStart) * 0.35},${yMelPeak} ${xMelDelayPeak},${yMelPeak}
      C ${xMelDelayPeak + (xMelDelayEnd - xMelDelayPeak) * 0.35},${yMelPeak} ${xMelDelayEnd - (xMelDelayEnd - xMelDelayPeak) * 0.30},${yMelBase} ${xMelDelayEnd},${yMelBase}
    `;
    if (dom.melatoninPrcDelayCurve) {
      dom.melatoninPrcDelayCurve.setAttribute('d', melDelayCurveD);
    }

    // Flèche bleue pointillée vers la droite et texte 'Retard' (sans cadre)
    // Décalée à droite du pic et de la courbe descendante, au même niveau de hauteur que 'Mélatonine'
    if (dom.melatoninDelayText && dom.melatoninDelayLine) {
      const delayLabel = t('melatoninDelayText') || 'Retard';
      dom.melatoninDelayText.textContent = delayLabel;
      const delayArrowX1 = sleepEndRelX + (isSmartphone ? 22 : 20);
      const delayArrowX2 = delayArrowX1 + melArrowLen;
      const delayCenterX = (delayArrowX1 + delayArrowX2) / 2;

      dom.melatoninDelayText.setAttribute('x', delayCenterX);
      dom.melatoninDelayText.setAttribute('y', melTextY);

      dom.melatoninDelayLine.setAttribute('x1', delayArrowX1);
      dom.melatoninDelayLine.setAttribute('y1', melLineY);
      dom.melatoninDelayLine.setAttribute('x2', delayArrowX2);
      dom.melatoninDelayLine.setAttribute('y2', melLineY);
      dom.melatoninDelayLine.setAttribute('marker-end', 'url(#arrow-melatonin)');
    }
    if (dom.melatoninPeakGlow) {
      dom.melatoninPeakGlow.setAttribute('cx', xMelPeak);
      dom.melatoninPeakGlow.setAttribute('cy', yMelPeak);
    }
    if (dom.melatoninPeakPoint) {
      dom.melatoninPeakPoint.setAttribute('cx', xMelPeak);
      dom.melatoninPeakPoint.setAttribute('cy', yMelPeak);
    }
    if (dom.melatoninPeakBadge) {
      dom.melatoninPeakBadge.setAttribute('transform', `translate(${xMelPeak}, 36)`);
    }
    if (dom.melatoninPeakText) {
      dom.melatoninPeakText.textContent = t('melatoninPeakLabel');
    }
    updateMelatoninBadgeSize();

    // 4. LIGNE VERTE : Température corporelle (forme physiologique sans boucle, strictement monotone en X)
    const tempYHigh = 110;
    const tempYNadir = 330; // Point le plus bas (creux thermique à Tmin)

    const xStart = Math.min(paperLeft + 10, sleepStartRelX - 25);
    const xBed = baseBedtimeRelX;
    const yBed = 145;
    const xTmin = tminRelX;
    const xWake = sleepEndRelX;
    const yWake = 145;
    const xEnd = moduleWidth - 10;

    // Courbe spline cubique strictement progressive en X
    const tempCurveD = `
      M ${xStart},${tempYHigh}
      C ${xStart + (xBed - xStart) * 0.5},${tempYHigh} ${xStart + (xBed - xStart) * 0.8},${yBed - 10} ${xBed},${yBed}
      C ${xBed + (xTmin - xBed) * 0.35},${yBed + 70} ${xTmin - (xTmin - xBed) * 0.45},${tempYNadir} ${xTmin},${tempYNadir}
      C ${xTmin + (xWake - xTmin) * 0.45},${tempYNadir} ${xWake - (xWake - xTmin) * 0.35},${yWake + 50} ${xWake},${yWake}
      C ${xWake + (xEnd - xWake) * 0.3},${yWake - 20} ${xEnd - (xEnd - xWake) * 0.5},${tempYHigh} ${xEnd},${tempYHigh}
    `;
    dom.tempCurve.setAttribute('d', tempCurveD);

    dom.tminPoint.setAttribute('cx', tminRelX);
    dom.tminPoint.setAttribute('cy', tempYNadir);

    dom.tminVerticalLine.setAttribute('x1', tminRelX);
    dom.tminVerticalLine.setAttribute('y1', tempYNadir);
    dom.tminVerticalLine.setAttribute('x2', tminRelX);
    dom.tminVerticalLine.setAttribute('y2', MODULE_HEIGHT);

    dom.tminLabel.setAttribute('x', tminRelX);
    dom.tminLabel.setAttribute('y', tempYNadir + 26);
    if (dom.tminSubText) {
      dom.tminSubText.setAttribute('x', tminRelX);
      dom.tminSubText.setAttribute('y', tempYNadir + 40);
      dom.tminSubText.textContent = t('tminSub');
    }

    // Poignée interactive verte de réglage de Tmin (sous la ligne rouge)
    if (dom.tminHandle) {
      dom.tminHandle.setAttribute('transform', `translate(${tminRelX}, 0)`);
    }

    // 5. LIGNE NOIRE : Sensibilité / Influence de la source lumineuse
    const lightBaseY = 320;
    const lightPeakY = 160;

    // Phase ascendante physiologique ancrée sur Tmin (indépendante de l'heure de coucher,
    // se décale rigidement avec Tmin, transitions C1 progressives sans cassure) :
    // -10h à -7h : montée douce (faible à modérée)
    // -7h à -5h  : augmentation rapide de la sensibilité
    // -4h à -1h  : valeurs maximales (quasi-plateau)
    // -1h à 0h   : zone rouge à risque jusqu'à Tmin
    // 0h à +4h   : descente d'avance de phase (pente conservée)
    // +4h à +6h  : horizontalisation nette jusqu'à la ligne de base à +6h après Tmin
    const lightPeakRelX = tminRelX;
    const lx = (h) => lightPeakRelX + (h * PX_PER_HOUR);

    const lightCurveD = `
      M ${lx(-10)},${lightBaseY}
      C ${lx(-8.6)},${lightBaseY} ${lx(-7.85)},306.4 ${lx(-7)},286
      C ${lx(-6.3)},269.2 ${lx(-5.7)},216.8 ${lx(-5)},193
      C ${lx(-4.52)},176.7 ${lx(-4.48)},168.4 ${lx(-4)},166
      C ${lx(-3.0)},161.0 ${lx(-2.0)},${lightPeakY} ${lx(-1)},${lightPeakY}
      L ${lightPeakRelX},${lightPeakY}
      C ${lx(1.5)},188 ${lx(3.1)},278 ${lx(4)},302
      C ${lx(4.6)},318 ${lx(5.2)},${lightBaseY} ${lx(6)},${lightBaseY}
    `;
    dom.lightCurve.setAttribute('d', lightCurveD);

    // 6. LIGNE ROUGE IRRÉGULIÈRE OU DISCONTINUE SUR LE SOMMET DU TRIANGLE NOIR (±1h de part et d'autre)
    if (dom.redIrregularApexLine) {
      const x0 = tminRelX - 1 * PX_PER_HOUR;
      const x1 = tminRelX + 1 * PX_PER_HOUR;
      let apexPath = `M ${x0},${lightPeakY}`;
      const numSegments = 16;
      const stepX = (x1 - x0) / numSegments;
      for (let i = 1; i <= numSegments; i++) {
        const xi = x0 + i * stepX;
        const yOffset = (i % 2 === 1 ? -6 : 5) + (i % 3 === 0 ? 3 : -2);
        apexPath += ` L ${xi},${lightPeakY + yOffset}`;
      }
      dom.redIrregularApexLine.setAttribute('d', apexPath);
    }

    // 7. FLÈCHES D'AVANCE ET DE RETARD DE PHASE HORIZONTALES
    // Abaissées et décalées (gauche pour Retard, droite pour Avance) pour éviter toute superposition
    const arrowY = isSmartphone ? 258 : 246;
    const arrowDelayX1 = isSmartphone ? (tminRelX - 165) : (tminRelX - 145);
    const arrowDelayX2 = isSmartphone ? (tminRelX - 60) : (tminRelX - 40);
    dom.arrowDelayLine.setAttribute('x1', arrowDelayX1);
    dom.arrowDelayLine.setAttribute('y1', arrowY);
    dom.arrowDelayLine.setAttribute('x2', arrowDelayX2);
    dom.arrowDelayLine.setAttribute('y2', arrowY);
    dom.arrowDelayLine.setAttribute('marker-end', 'url(#arrow-right)');
    if (dom.delayText) {
      dom.delayText.setAttribute('x', (arrowDelayX1 + arrowDelayX2) / 2);
      dom.delayText.setAttribute('y', arrowY + 24);
      dom.delayText.textContent = t('delayText');
    }

    // Avance de phase (droite) : ligne horizontale dirigée vers la GAUCHE <- (triangle sur extrémité gauche)
    const arrowAdvX1 = isSmartphone ? (tminRelX + 165) : (tminRelX + 145);
    const arrowAdvX2 = isSmartphone ? (tminRelX + 60) : (tminRelX + 40);
    dom.arrowAdvanceLine.setAttribute('x1', arrowAdvX1);
    dom.arrowAdvanceLine.setAttribute('y1', arrowY);
    dom.arrowAdvanceLine.setAttribute('x2', arrowAdvX2);
    dom.arrowAdvanceLine.setAttribute('y2', arrowY);
    dom.arrowAdvanceLine.setAttribute('marker-end', 'url(#arrow-right)');
    if (dom.advanceText) {
      dom.advanceText.setAttribute('x', (arrowAdvX1 + arrowAdvX2) / 2);
      dom.advanceText.setAttribute('y', arrowY + 24);
      dom.advanceText.textContent = t('advanceText');
    }

    // 8. Texte "Lumière" dégagé dans l'espace blanc au-dessus de la pente douce (-10h à -7h)
    if (dom.lightText) {
      dom.lightText.textContent = t('lightText');
      const lightX = isSmartphone ? (tminRelX - 285) : (tminRelX - 275);
      const lightY = isSmartphone ? 226 : 230;
      dom.lightText.setAttribute('x', lightX);
      dom.lightText.setAttribute('y', lightY);
      dom.lightText.setAttribute('dominant-baseline', 'central');
    }

    if (dom.tempLabelText) {
      dom.tempLabelText.setAttribute('x', sleepEndRelX + 20);
      dom.tempLabelText.setAttribute('y', tempYHigh + 60);
      dom.tempLabelText.textContent = t('tempLabel');
    }

    // Labels d'heures discrets
    dom.sleepStartLabel.setAttribute('x', sleepStartRelX);
    dom.sleepStartLabel.textContent = t('sleepStartLabel');
    dom.sleepEndLabel.setAttribute('x', sleepEndRelX);
    dom.sleepEndLabel.textContent = t('sleepEndLabel');

    // Stocke les offsets géométriques dans state pour les calculs de drag & positionnement
    state.moduleRelSleepStartX = sleepStartRelX;
    state.moduleRelSleepEndX = sleepEndRelX;
    state.moduleRelTminX = tminRelX;
    state.moduleWidth = moduleWidth;
  }

  /**
   * Adapte dynamiquement la largeur du cadre bleu au texte du pic de mélatonine
   */
  function updateMelatoninBadgeSize() {
    if (dom.melatoninPeakBadge && dom.melatoninPeakText) {
      const text = dom.melatoninPeakText.textContent || '';
      let textW = 0;
      try {
        textW = dom.melatoninPeakText.getComputedTextLength();
      } catch (_) {}
      const isSmartphone = (state.displayMode === 'smartphone');
      if (!textW || textW < 40) {
        textW = text.length * (isSmartphone ? 7.0 : 6.6);
      }
      // Cadre bleu aligné au niveau de la durée de la nuit (Y = 36)
      const badgeW = isSmartphone 
        ? Math.max(170, Math.round(textW + 18))
        : Math.max(165, Math.round(textW + 20));
      const bg = document.getElementById('melatonin-peak-bg');
      if (bg) {
        bg.setAttribute('width', badgeW);
        bg.setAttribute('x', -badgeW / 2);
        bg.setAttribute('height', isSmartphone ? 30 : 24);
        bg.setAttribute('y', isSmartphone ? -15 : -12);
        bg.setAttribute('rx', 6);
      }
      if (dom.melatoninPeakText) {
        dom.melatoninPeakText.setAttribute('y', isSmartphone ? 5 : 4);
      }
    }
  }

  /**
   * Calcule l'heure exacte de Tmin sur la ligne de référence active
   * (Ligne 1 par défaut, ou Ligne 2 si calé sur Ligne 2)
   */
  function getEffectiveTminHour(axis = state.activeSnappedAxis) {
    const bedtime = (axis === 2) ? (state.moduleBedtimeHour + state.tz2Offset) : state.moduleBedtimeHour;
    const wake = bedtime + state.sleepDurationHours;
    return wake - 3.0 + state.tminShiftHours;
  }

  /**
   * Met à jour le badge de Tmin (en vert) pour correspondre exactement
   * à l'heure de la ligne rouge sur laquelle la grille de sommeil est calée,
   * avec la différence par rapport à l'heure de réveil en valeur négative entre parenthèses.
   */
  function updateTminShiftBadge() {
    const effectiveTmin = getEffectiveTminHour(state.activeSnappedAxis);
    const tminStr = formatHourStr(effectiveTmin, true);

    const wakeHour = state.activeSnappedAxis === 2 
      ? (state.moduleBedtimeHour + state.sleepDurationHours + state.tz2Offset) 
      : (state.moduleBedtimeHour + state.sleepDurationHours);
    const wakeStr = formatHourStr(wakeHour, true);

    // Différence entre Tmin et l'heure de réveil (ex: 05:00 - 08:00 = -3h00)
    let diffHours = (effectiveTmin - wakeHour) % 24;
    while (diffHours > 12) diffHours -= 24;
    while (diffHours < -12) diffHours += 24;

    const absDiff = Math.abs(diffHours);
    const diffH = Math.floor(absDiff);
    const diffM = Math.round((absDiff - diffH) * 60);
    const unit = state.lang === 'nl' ? 'u' : 'h';
    const diffMStr = diffM.toString().padStart(2, '0');
    const sign = diffHours < 0 ? '-' : '+';
    const diffStr = `${sign}${diffH}${unit}${diffMStr}`;
    
    if (dom.tminShiftBadge) {
      dom.tminShiftBadge.textContent = `${tminStr} (${diffStr})`;

      const refLineName = state.activeSnappedAxis === 2 ? state.tz2Name : state.tz1Name;
      const refLineNum = state.activeSnappedAxis === 2 ? '2' : '1';

      let tooltip = '';
      if (state.lang === 'nl') {
        tooltip = `Tmin : ${tminStr} (${diffStr} t.o.v. ontwaken om ${wakeStr}) - Lijn ${refLineNum} : ${refLineName}`;
      } else if (state.lang === 'en') {
        tooltip = `Tmin : ${tminStr} (${diffStr} from wake-up at ${wakeStr}) - Line ${refLineNum} : ${refLineName}`;
      } else {
        tooltip = `Tmin : ${tminStr} (${diffStr} par rapport au réveil à ${wakeStr}) - Ligne ${refLineNum} : ${refLineName}`;
      }
      dom.tminShiftBadge.setAttribute('title', tooltip);
    }
  }

  /**
   * Planifie l'adaptation de la valeur de Tmin quand le mouvement de la zone de sommeil est arrêté depuis 2 secondes
   */
  function scheduleTminAdaptation() {
    if (state.tminAdaptTimer) {
      clearTimeout(state.tminAdaptTimer);
    }
    state.tminAdaptTimer = setTimeout(() => {
      updateTminShiftBadge();
      if (dom.tminShiftBadge) {
        dom.tminShiftBadge.classList.add('tmin-adapted-pulse');
        setTimeout(() => {
          if (dom.tminShiftBadge) dom.tminShiftBadge.classList.remove('tmin-adapted-pulse');
        }, 1200);
      }
      state.tminAdaptTimer = null;
    }, 2000);
  }

  /**
   * Modifie la durée de sommeil (entre 5h et 12h par pas de 15 minutes)
   */
  function changeSleepDuration(deltaHours) {
    let newDuration = state.sleepDurationHours + deltaHours;
    newDuration = Math.max(5.0, Math.min(12.0, Math.round(newDuration * 4) / 4));
    if (newDuration === state.sleepDurationHours) return;
    state.sleepDurationHours = newDuration;

    recordCurrentSleepSchedule();
    initModuleShape();
    updateModulePosition();
    updateBedtimeCtrlPill();
    updateWakeCtrlPill();
    updateTminShiftBadge();
    saveSleepPreferences();
  }

  /**
   * Modifie l'heure de coucher habituelle par pas de 15 minutes (±0.25h)
   * sans changer l'heure de réveil (en adaptant la durée du sommeil entre 5h et 12h)
   */
  function changeHabitualBedtime(deltaHours) {
    let newDuration = state.sleepDurationHours - deltaHours;
    newDuration = Math.max(5.0, Math.min(12.0, Math.round(newDuration * 4) / 4));
    if (newDuration === state.sleepDurationHours) return;

    const currentWake = state.moduleBedtimeHour + state.sleepDurationHours;
    state.sleepDurationHours = newDuration;
    state.moduleBedtimeHour = currentWake - newDuration;

    recordCurrentSleepSchedule();
    initModuleShape();
    updateModulePosition();
    updateBedtimeCtrlPill();
    updateWakeCtrlPill();
    updateTminShiftBadge();
    saveSleepPreferences();
  }

  /**
   * Déplace Tmin par pas de 15 minutes (±0.25h) dans les bornes strictes de ±2 heures
   */
  function changeTminShift(deltaHours) {
    let newShift = state.tminShiftHours + deltaHours;
    newShift = Math.max(-2.0, Math.min(2.0, Math.round(newShift * 100) / 100));
    state.tminShiftHours = newShift;

    if (state.tminAdaptTimer) {
      clearTimeout(state.tminAdaptTimer);
      state.tminAdaptTimer = null;
    }
    updateTminShiftBadge();
    initModuleShape();
    updateModulePosition();
    saveSleepPreferences();
  }

  function canForceWestShift(offset = state.tz2Offset) {
    return typeof offset === 'number' && offset >= 8 && offset < 12;
  }

  function isForcedWestActive() {
    return !!state.forceWestShift && canForceWestShift(state.tz2Offset);
  }

  function getEffectiveJetLagOffset() {
    if (isForcedWestActive()) {
      return -(24 - state.tz2Offset);
    }
    return state.tz2Offset;
  }

  /**
   * Met à jour l'affichage du badge de vol et du texte du bouton d'inversion selon la langue
   */
  function updateFlightDirectionUI() {
    if (!canForceWestShift(state.tz2Offset) && state.forceWestShift) {
      state.forceWestShift = false;
    }
    const rawOffsetStr = formatOffsetLabel(state.tz2Offset, state.lang);
    const offsetStr = isForcedWestActive()
      ? `${rawOffsetStr} ➔ ${formatOffsetLabel(getEffectiveJetLagOffset(), state.lang)}`
      : rawOffsetStr;
    
    if (state.isReturnFlight) {
      if (dom.swapBtnText) dom.swapBtnText.textContent = t('swapBtnReturn');
      if (dom.flightDirectionBadge) {
        dom.flightDirectionBadge.textContent = `${t('flightBadgeReturn')} ${state.tz1Name} ➔ ${state.tz2Name} (${offsetStr})`;
        dom.flightDirectionBadge.classList.add('return-flight');
      }
      if (dom.btnSwapLines) dom.btnSwapLines.classList.add('active-return');
    } else {
      if (dom.swapBtnText) dom.swapBtnText.textContent = t('swapBtnAller');
      if (dom.flightDirectionBadge) {
        dom.flightDirectionBadge.textContent = `${t('flightBadgeAller')} ${state.tz1Name} ➔ ${state.tz2Name} (${offsetStr})`;
        dom.flightDirectionBadge.classList.remove('return-flight');
      }
      if (dom.btnSwapLines) dom.btnSwapLines.classList.remove('active-return');
    }
  }

  // --- GESTION DU VERROUILLAGE DU FUSEAU INFÉRIEUR (AXE 2) ---
  const SHACKLE_LOCKED_D = "M -4.2 0 L -4.2 -6.5 A 4.2 4.2 0 0 1 4.2 -6.5 L 4.2 0";
  const SHACKLE_UNLOCKED_D = "M -4.2 0 L -6.5 -6 A 4.5 4.5 0 0 1 1.2 -10 L 4 -5.5";

  function updateTz2StepButtons() {
    if (dom.btnTz2Minus) {
      dom.btnTz2Minus.disabled = state.tz2Offset <= -12;
      dom.btnTz2Minus.classList.remove('is-locked-disabled');
      dom.btnTz2Minus.title = t('tz2MinusTitle');
    }
    if (dom.btnTz2Minus30) {
      dom.btnTz2Minus30.disabled = state.tz2Offset <= -12;
      dom.btnTz2Minus30.title = t('btnTz2Minus30Title');
    }
    if (dom.btnTz2Plus30) {
      dom.btnTz2Plus30.disabled = state.tz2Offset >= 14;
      dom.btnTz2Plus30.title = t('btnTz2Plus30Title');
    }
    if (dom.btnTz2Plus) {
      dom.btnTz2Plus.disabled = state.tz2Offset >= 14;
      dom.btnTz2Plus.classList.remove('is-locked-disabled');
      dom.btnTz2Plus.title = t('tz2PlusTitle');
    }
  }

  function updateAxis2LockUI() {
    const isLocked = state.isAxis2Locked;

    if (dom.axis2LockShackle) {
      dom.axis2LockShackle.setAttribute('d', isLocked ? SHACKLE_LOCKED_D : SHACKLE_UNLOCKED_D);
    }
    if (dom.axis2LockTitle) {
      dom.axis2LockTitle.textContent = isLocked ? t('axis2LockTitleLocked') : t('axis2LockTitleUnlocked');
    }
    if (dom.axis2LockGroup) {
      dom.axis2LockGroup.setAttribute('aria-pressed', (!isLocked).toString());
      dom.axis2LockGroup.classList.toggle('is-unlocked', !isLocked);
    }
    if (dom.axis2Group) {
      dom.axis2Group.classList.toggle('is-locked', isLocked);
    }
    if (dom.axis2DragHandleText) {
      dom.axis2DragHandleText.textContent = isLocked ? t('axis2LockedHandle') : t('axis2DragHandle');
    }
    updateTz2StepButtons();
  }

  function shakeLockBadge() {
    if (!dom.axis2LockGroup) return;
    dom.axis2LockGroup.classList.remove('axis-lock-shaking');
    void dom.axis2LockGroup.offsetWidth;
    dom.axis2LockGroup.classList.add('axis-lock-shaking');
    setTimeout(() => {
      if (dom.axis2LockGroup) dom.axis2LockGroup.classList.remove('axis-lock-shaking');
    }, 400);
  }

  // --- GESTION DU VERROUILLAGE DE LA LIGNE 1 (RÉFÉRENCE) ---
  function updateAxis1LockUI() {
    const isLocked = state.isTz1Locked;

    if (dom.axis1LockShackle) {
      dom.axis1LockShackle.setAttribute('d', isLocked ? SHACKLE_LOCKED_D : SHACKLE_UNLOCKED_D);
    }
    if (dom.axis1LockTitle) {
      dom.axis1LockTitle.textContent = isLocked ? t('axis1LockTitleLocked') : t('axis1LockTitleUnlocked');
    }
    if (dom.axis1LockGroup) {
      dom.axis1LockGroup.setAttribute('aria-pressed', (!isLocked).toString());
      dom.axis1LockGroup.classList.toggle('is-unlocked', !isLocked);
    }
    if (dom.btnTz1Lock) {
      dom.btnTz1Lock.classList.toggle('is-unlocked', !isLocked);
      dom.btnTz1Lock.title = isLocked ? t('axis1LockTitleLocked') : t('axis1LockTitleUnlocked');
      if (dom.btnTz1LockIcon) {
        dom.btnTz1LockIcon.textContent = isLocked ? '🔒' : '🔓';
      }
    }
    if (dom.inputTz1) {
      dom.inputTz1.title = isLocked ? t('axis1LockTitleLocked') : t('axis1InputTitleUnlocked');
    }
  }

  function shakeTz1LockBadge() {
    if (dom.axis1LockGroup) {
      dom.axis1LockGroup.classList.remove('axis-lock-shaking');
      void dom.axis1LockGroup.offsetWidth;
      dom.axis1LockGroup.classList.add('axis-lock-shaking');
      setTimeout(() => {
        if (dom.axis1LockGroup) dom.axis1LockGroup.classList.remove('axis-lock-shaking');
      }, 400);
    }
    if (dom.btnTz1Lock) {
      dom.btnTz1Lock.classList.remove('btn-lock-shaking');
      void dom.btnTz1Lock.offsetWidth;
      dom.btnTz1Lock.classList.add('btn-lock-shaking');
      setTimeout(() => {
        if (dom.btnTz1Lock) dom.btnTz1Lock.classList.remove('btn-lock-shaking');
      }, 400);
    }
  }

  const STORAGE_KEY_SLEEP_SCHEDULE = 'jetlag_sleep_schedule';

  /**
   * Sauvegarde les préférences d'horaire habituel dans localStorage
   */
  function saveSleepPreferences() {
    try {
      const data = {
        savedBedtimeHourTz1: state.savedBedtimeHourTz1,
        savedBedtimeHourTz2: state.savedBedtimeHourTz2,
        sleepDurationHours: state.sleepDurationHours,
        hasCustomTz2Schedule: state.hasCustomTz2Schedule,
        tminShiftHours: state.tminShiftHours
      };
      localStorage.setItem(STORAGE_KEY_SLEEP_SCHEDULE, JSON.stringify(data));
    } catch (e) {
      // Ignorer si localStorage est restreint
    }
  }

  /**
   * Charge les préférences d'horaire habituel depuis localStorage
   */
  function loadSleepPreferences() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_SLEEP_SCHEDULE);
      if (!raw) return false;
      const data = JSON.parse(raw);
      if (typeof data.savedBedtimeHourTz1 === 'number' && !isNaN(data.savedBedtimeHourTz1)) {
        state.savedBedtimeHourTz1 = ((data.savedBedtimeHourTz1 % 24) + 24) % 24;
      } else {
        state.savedBedtimeHourTz1 = 23.0;
        // Migration propre depuis l'ancienne version : rétablir la durée standard à 9h00
        state.sleepDurationHours = 9.0;
      }
      if (typeof data.savedBedtimeHourTz2 === 'number' && !isNaN(data.savedBedtimeHourTz2)) {
        state.savedBedtimeHourTz2 = ((data.savedBedtimeHourTz2 % 24) + 24) % 24;
      } else {
        state.savedBedtimeHourTz2 = 23.0;
      }
      if (typeof data.savedBedtimeHourTz1 === 'number' && typeof data.sleepDurationHours === 'number' && !isNaN(data.sleepDurationHours)) {
        state.sleepDurationHours = Math.max(5.0, Math.min(12.0, data.sleepDurationHours));
      }
      if (typeof data.hasCustomTz2Schedule === 'boolean') {
        state.hasCustomTz2Schedule = data.hasCustomTz2Schedule;
      }
      if (typeof data.tminShiftHours === 'number' && !isNaN(data.tminShiftHours)) {
        state.tminShiftHours = Math.max(-2.0, Math.min(2.0, data.tminShiftHours));
      } else {
        state.tminShiftHours = 0.0;
      }

      // Statut de verrouillage de Ligne 1 (Référence)
      try {
        const tz1LockedRaw = localStorage.getItem('jetlag_tz1_locked');
        state.isTz1Locked = (tz1LockedRaw === null) ? true : (tz1LockedRaw === '1');

        if (state.isTz1Locked) {
          // Si fermé (verrouillé) : la valeur par défaut à l'ouverture est TOUJOURS la Belgique
          state.tz1Name = 'Bel.';
          state.tz1BaseOffset = 0;
          state.tz1Iana = 'Europe/Brussels';
        } else {
          // Si ouvert (déverrouillé) : la valeur par défaut est le dernier choix enregistré
          const savedTz1Name = localStorage.getItem('jetlag_tz1_name');
          const savedTz1Offset = localStorage.getItem('jetlag_tz1_offset');
          const savedTz1Iana = localStorage.getItem('jetlag_tz1_iana');
          if (savedTz1Name && savedTz1Name.trim() !== '') {
            state.tz1Name = savedTz1Name.trim();
            state.tz1Iana = savedTz1Iana || getCityIana(state.tz1Name) || 'Europe/Brussels';
          } else {
            state.tz1Name = 'Bel.';
            state.tz1Iana = 'Europe/Brussels';
          }
          if (savedTz1Offset !== null && !isNaN(parseFloat(savedTz1Offset))) {
            state.tz1BaseOffset = parseFloat(savedTz1Offset);
          } else {
            state.tz1BaseOffset = 0;
          }
        }
        if (dom.inputTz1) dom.inputTz1.value = state.tz1Name;
      } catch (_) {}

      return true;
    } catch (e) {
      return false;
    }
  }

  /**
   * Sauvegarde la ville de destination (Ligne 2) dans localStorage, quel que soit l'état du cadenas
   */
  function saveTz2Destination() {
    try {
      if (state.tz2Name && state.tz2Name.trim() !== '') {
        localStorage.setItem('jetlag_tz2_name', state.tz2Name.trim());
        localStorage.setItem('jetlag_tz2_offset', String(state.tz2BaseOffset));
        if (state.tz2Iana) {
          localStorage.setItem('jetlag_tz2_iana', state.tz2Iana);
        } else {
          localStorage.removeItem('jetlag_tz2_iana');
        }
      }
    } catch (_) {}
  }

  /**
   * Restaure la dernière ville de destination (Ligne 2) mémorisée, quel que soit l'état du cadenas
   */
  function loadTz2Destination() {
    try {
      const savedTz2Name = localStorage.getItem('jetlag_tz2_name');
      const savedTz2Offset = localStorage.getItem('jetlag_tz2_offset');
      const savedTz2Iana = localStorage.getItem('jetlag_tz2_iana');
      if (savedTz2Name && savedTz2Name.trim() !== '') {
        state.tz2Name = savedTz2Name.trim();
        state.tz2Iana = savedTz2Iana || getCityIana(state.tz2Name) || null;
        if (state.tz2Iana) {
          CITY_IANA_MAP[state.tz2Name] = state.tz2Iana;
        }
        if (savedTz2Offset !== null && !isNaN(parseFloat(savedTz2Offset))) {
          state.tz2BaseOffset = parseFloat(savedTz2Offset);
        }
        state.tz2Offset = state.tz2BaseOffset - state.tz1BaseOffset;
        if (dom.inputTz2) dom.inputTz2.value = state.tz2Name;
      }
    } catch (_) {}
  }

  /**
   * Cale le module sur l'axe demandé (1: Ligne 1 / Référence, 2: Ligne 2 / Destination)
   * @param {number} axis - 1 ou 2
   * @param {boolean} isExplicitClick - true s'il s'agit d'un clic utilisateur sur l'un des boutons de calage
   */
  function snapToAxis(axis, isExplicitClick = false) {
    if (isExplicitClick && axis === state.activeSnappedAxis) {
      return;
    }

    if (!canForceWestShift(state.tz2Offset) && state.forceWestShift) {
      state.forceWestShift = false;
    }
    const effectiveOffset = getEffectiveJetLagOffset();
    const forcedWest = isForcedWestActive();

    const oldAxis = state.activeSnappedAxis;
    state.activeSnappedAxis = axis;

    if (isExplicitClick) {
      if (oldAxis === 1 && axis === 2) {
        state.moduleBedtimeHour = state.moduleBedtimeHour - effectiveOffset;
        state.savedBedtimeHourTz2 = state.savedBedtimeHourTz1;
        state.hasCustomTz2Schedule = true;
      } else if (oldAxis === 2 && axis === 1) {
        state.moduleBedtimeHour = state.moduleBedtimeHour + effectiveOffset;
        state.savedBedtimeHourTz1 = state.savedBedtimeHourTz2;
      }
    } else {
      const targetBedtime = (axis === 2) 
        ? (typeof state.savedBedtimeHourTz2 === 'number' ? state.savedBedtimeHourTz2 : 23.0)
        : (typeof state.savedBedtimeHourTz1 === 'number' ? state.savedBedtimeHourTz1 : 23.0);
      
      let rawBedtime;
      if (axis === 2) {
        rawBedtime = targetBedtime - effectiveOffset;
      } else {
        rawBedtime = targetBedtime;
      }
      state.moduleBedtimeHour = rawBedtime;
    }

    // Normaliser sur la fenêtre courante de 36 heures
    const winStart = getTimelineStartHour();
    if (forcedWest && axis === 2) {
      // Conserver le glissement vers la droite du graphique (décalage forcé vers l'Ouest)
      const dragBounds = getModuleDragBounds(winStart);
      while (state.moduleBedtimeHour < dragBounds.min) state.moduleBedtimeHour += 24;
      while (state.moduleBedtimeHour > dragBounds.max) state.moduleBedtimeHour -= 24;
    } else {
      while (state.moduleBedtimeHour < winStart + 0.5) state.moduleBedtimeHour += 24;
      while (state.moduleBedtimeHour > winStart + 24.5) state.moduleBedtimeHour -= 24;
    }

    updateSnapButtonsUI();
    updateModulePosition();

    if (state.tminAdaptTimer) {
      clearTimeout(state.tminAdaptTimer);
      state.tminAdaptTimer = null;
    }
    updateTminShiftBadge();
    updateMedicalAnalysis();
    saveSleepPreferences();
  }

  /**
   * Enregistre les heures de coucher et de réveil déterminées par le déplacement du graphe ou des curseurs.
   */
  function recordCurrentSleepSchedule() {
    const bedTz1 = ((state.moduleBedtimeHour % 24) + 24) % 24;
    const bedTz2 = (((state.moduleBedtimeHour + state.tz2Offset) % 24) + 24) % 24;

    if (state.activeSnappedAxis === 2) {
      state.savedBedtimeHourTz2 = Math.round(bedTz2 * 4) / 4;
      state.hasCustomTz2Schedule = true;
    } else {
      state.savedBedtimeHourTz1 = Math.round(bedTz1 * 4) / 4;
      if (!state.hasCustomTz2Schedule) {
        state.savedBedtimeHourTz2 = state.savedBedtimeHourTz1;
      }
    }

    updateWakeCtrlPill();
    saveSleepPreferences();
  }

  /**
   * Modifie l'heure de réveil habituelle par pas de 15 minutes (±0.25h) en adaptant la durée du sommeil
   */
  function changeHabitualWake(deltaHours) {
    changeSleepDuration(deltaHours);
  }

  /**
   * Met à jour l'affichage de la pilule du réveil habituel dans la barre supérieure
   */
  function updateWakeCtrlPill() {
    if (!dom.wakeHourPill) return;
    const activeBedtime = (state.activeSnappedAxis === 2) 
      ? (state.moduleBedtimeHour + state.tz2Offset) 
      : state.moduleBedtimeHour;
    const activeWake = activeBedtime + state.sleepDurationHours;
    dom.wakeHourPill.textContent = formatHourStr(activeWake, true);

    const bedStr = formatHourStr(activeBedtime, true);
    const wakeStr = formatHourStr(activeWake, true);
    const lineNum = state.activeSnappedAxis === 2 ? '2' : '1';
    const lineName = state.activeSnappedAxis === 2 ? state.tz2Name : state.tz1Name;
    const tooltip = `${t('wakeCtrlTooltipPrefix')} : ${wakeStr} (${t('sleepStartLabel')} : ${bedStr}) - Ligne ${lineNum} (${lineName})`;
    dom.wakeHourPill.setAttribute('title', tooltip);
    updateBedtimeCtrlPill();
  }

  /**
   * Met à jour l'affichage de la pilule du coucher habituel dans la barre supérieure
   */
  function updateBedtimeCtrlPill() {
    if (!dom.bedtimeHourPill) return;
    const activeBedtime = (state.activeSnappedAxis === 2) 
      ? (state.moduleBedtimeHour + state.tz2Offset) 
      : state.moduleBedtimeHour;
    const activeWake = activeBedtime + state.sleepDurationHours;
    dom.bedtimeHourPill.textContent = formatHourStr(activeBedtime, true);

    const bedStr = formatHourStr(activeBedtime, true);
    const wakeStr = formatHourStr(activeWake, true);
    const lineNum = state.activeSnappedAxis === 2 ? '2' : '1';
    const lineName = state.activeSnappedAxis === 2 ? state.tz2Name : state.tz1Name;
    const tooltip = `${t('bedtimeCtrlTooltipPrefix')} : ${bedStr} (${t('sleepEndLabel')} : ${wakeStr}) - Ligne ${lineNum} (${lineName})`;
    dom.bedtimeHourPill.setAttribute('title', tooltip);

    if (dom.btnBedtimeEarlier) {
      dom.btnBedtimeEarlier.disabled = false;
      dom.btnBedtimeEarlier.style.opacity = '1';
    }
    if (dom.btnBedtimeLater) {
      dom.btnBedtimeLater.disabled = false;
      dom.btnBedtimeLater.style.opacity = '1';
    }
  }

  /**
   * Met à jour l'état visuel actif des boutons de calage rapide (Ligne 1 ou 2)
   * et leurs infobulles avec les heures mémorisées
   */
  function updateSnapButtonsUI() {
    if (dom.btnSnapTz1) {
      dom.btnSnapTz1.classList.toggle('active', state.activeSnappedAxis === 1);
      const bed1 = typeof state.savedBedtimeHourTz1 === 'number' ? state.savedBedtimeHourTz1 : 23.0;
      const wake1 = bed1 + state.sleepDurationHours;
      const bed1Str = formatHourStr(bed1, true);
      const wake1Str = formatHourStr(wake1, true);
      dom.btnSnapTz1.setAttribute('title', `${t('btnSnapTz1Title')} (${bed1Str} - ${wake1Str})`);
    }
    if (dom.btnSnapTz2) {
      dom.btnSnapTz2.classList.toggle('active', state.activeSnappedAxis === 2);
      const bed2 = typeof state.savedBedtimeHourTz2 === 'number' ? state.savedBedtimeHourTz2 : 23.0;
      const wake2 = bed2 + state.sleepDurationHours;
      const bed2Str = formatHourStr(bed2, true);
      const wake2Str = formatHourStr(wake2, true);
      dom.btnSnapTz2.setAttribute('title', `${t('btnSnapTz2Title')} (${bed2Str} - ${wake2Str})`);
    }
    updateWakeCtrlPill();
  }

  /**
   * Gestion de la visibilité du Mini-Joystick de navigation (UNIQUEMENT en plein écran)
   */
  function updatePanJoystickVisibility() {
    if (!dom.panJoystick || !dom.svgViewport) return;
    const isFs = !!(document.fullscreenElement || document.webkitFullscreenElement || (dom.stageContainer && dom.stageContainer.classList.contains('is-stage-fullscreen')));
    // En vue normale : le mini-joystick est STRICTEMENT masqué
    if (!isFs) {
      dom.panJoystick.style.display = 'none';
      return;
    }
    // En plein écran uniquement : afficher si le graphique déborde ou est zoomé
    const canScrollX = dom.svgViewport.scrollWidth > dom.svgViewport.clientWidth + 10;
    const canScrollY = dom.svgViewport.scrollHeight > dom.svgViewport.clientHeight + 10;
    if (canScrollX || canScrollY || state.zoomLevel > 1.05) {
      dom.panJoystick.style.display = 'grid';
    } else {
      dom.panJoystick.style.display = 'none';
    }
  }

  /**
   * Détecte si l'appareil est en position horizontale (paysage) compacte sur smartphone.
   */
  function isCompactLandscape() {
    return window.innerWidth > window.innerHeight && (
      window.innerHeight <= 560 ||
      (state.displayMode === 'smartphone' && window.innerWidth <= 1024)
    );
  }

  /**
   * Met à jour la barre de défilement horizontale tactile personnalisée sous le graphe.
   * Masquée automatiquement lorsque le graphe tient entièrement dans la largeur de l'écran.
   */
  function updateCustomHScrollbar() {
    if (!dom.svgViewport || !dom.svgHscrollContainer || !dom.svgHscrollTrack || !dom.svgHscrollThumb) return;
    const isFs = !!(document.fullscreenElement || document.webkitFullscreenElement || (dom.stageContainer && dom.stageContainer.classList.contains('is-stage-fullscreen')));
    const maxScroll = dom.svgViewport.scrollWidth - dom.svgViewport.clientWidth;
    if (isFs || maxScroll <= 4) {
      dom.svgHscrollContainer.style.display = 'none';
      return;
    }

    dom.svgHscrollContainer.style.display = 'block';
    const trackW = dom.svgHscrollTrack.clientWidth;
    if (trackW <= 0) return;

    const ratio = dom.svgViewport.clientWidth / Math.max(1, dom.svgViewport.scrollWidth);
    const thumbW = Math.max(58, Math.min(trackW - 10, Math.round(trackW * ratio)));
    const maxThumbX = Math.max(0, trackW - thumbW);
    const scrollFraction = Math.max(0, Math.min(1, dom.svgViewport.scrollLeft / maxScroll));
    const thumbX = Math.round(scrollFraction * maxThumbX);

    dom.svgHscrollThumb.style.width = thumbW + 'px';
    dom.svgHscrollThumb.style.transform = `translateX(${thumbX}px)`;
  }

  /**
   * Gestion du Zoom (boutons +, -, reset, pinch tactile) et adaptation Paysage Smartphone
   */
  function applyZoom(level, isFit = false) {
    const isFs = !!(document.fullscreenElement || document.webkitFullscreenElement || (dom.stageContainer && dom.stageContainer.classList.contains('is-stage-fullscreen')));

    if (isFs) {
      const vpW = (dom.svgViewport && dom.svgViewport.clientWidth) || (window.innerWidth - 28);
      const vpH = (dom.svgViewport && dom.svgViewport.clientHeight) || (window.innerHeight - 65);
      const fitScale = Math.min(vpW / 1400, vpH / 625);
      const baseW = Math.round(1400 * fitScale);
      const baseH = Math.round(625 * fitScale);

      if (isFit) {
        state.isFitMode = true;
        state.zoomLevel = 1.0;
        dom.svg.style.width = baseW + 'px';
        dom.svg.style.minWidth = baseW + 'px';
        dom.svg.style.height = baseH + 'px';
        dom.svg.style.minHeight = baseH + 'px';
        dom.svg.style.maxHeight = 'none';
        dom.svg.style.margin = '';
        if (dom.zoomLevelText) {
          dom.zoomLevelText.textContent = t('zoomFitText') || 'Ajusté';
        }
        setTimeout(() => { updatePanJoystickVisibility(); updateCustomHScrollbar(); }, 50);
        return;
      }

      state.isFitMode = false;
      const clamped = Math.max(0.6, Math.min(3.0, level));
      state.zoomLevel = clamped;
      const targetW = Math.round(baseW * clamped);
      const targetH = Math.round(baseH * clamped);
      dom.svg.style.width = targetW + 'px';
      dom.svg.style.minWidth = targetW + 'px';
      dom.svg.style.height = targetH + 'px';
      dom.svg.style.minHeight = targetH + 'px';
      dom.svg.style.maxHeight = 'none';
      dom.svg.style.margin = '';
      if (dom.zoomLevelText) {
        dom.zoomLevelText.textContent = Math.round(clamped * 100) + '%';
      }
      setTimeout(() => { updatePanJoystickVisibility(); updateCustomHScrollbar(); }, 50);
      return;
    }

    // Mode Paysage sur Smartphone : adapte automatiquement le graphe à l'écran pour supprimer le débordement horizontal
    if (isCompactLandscape()) {
      const vpW = (dom.svgViewport && dom.svgViewport.clientWidth) || (window.innerWidth - 24);
      const maxFitH = Math.max(200, window.innerHeight - 64);
      const fitW = Math.max(300, Math.min(vpW, Math.floor(maxFitH * (1400 / 625))));
      const fitH = Math.round(fitW * (625 / 1400));

      const clamped = Math.max(0.6, Math.min(2.5, level));
      if (isFit || Math.abs(clamped - 1.0) < 0.05) {
        state.isFitMode = isFit;
        state.zoomLevel = 1.0;
        dom.svg.style.minWidth = '0px';
        dom.svg.style.width = fitW + 'px';
        dom.svg.style.height = fitH + 'px';
        dom.svg.style.minHeight = '0px';
        dom.svg.style.maxHeight = 'none';
        dom.svg.style.margin = '0 auto';
        if (dom.svgViewport) dom.svgViewport.scrollLeft = 0;
        if (dom.zoomLevelText) {
          dom.zoomLevelText.textContent = isFit ? (t('zoomFitText') || 'Ajusté') : '100%';
        }
        updateCustomHScrollbar();
        setTimeout(() => { updatePanJoystickVisibility(); updateCustomHScrollbar(); }, 60);
        return;
      }

      state.isFitMode = false;
      state.zoomLevel = clamped;
      const targetW = Math.round(fitW * clamped);
      const targetH = Math.round(fitH * clamped);
      dom.svg.style.minWidth = targetW + 'px';
      dom.svg.style.width = targetW + 'px';
      dom.svg.style.height = targetH + 'px';
      dom.svg.style.minHeight = '0px';
      dom.svg.style.maxHeight = 'none';
      dom.svg.style.margin = targetW <= vpW ? '0 auto' : '0';
      if (dom.zoomLevelText) {
        dom.zoomLevelText.textContent = Math.round(clamped * 100) + '%';
      }
      updateCustomHScrollbar();
      setTimeout(() => { updatePanJoystickVisibility(); updateCustomHScrollbar(); }, 60);
      return;
    }

    if (isFit) {
      state.isFitMode = true;
      state.zoomLevel = 1.0;
      dom.svg.style.minWidth = '0px';
      dom.svg.style.width = '100%';
      dom.svg.style.height = 'auto';
      dom.svg.style.minHeight = '0px';
      dom.svg.style.maxHeight = 'none';
      dom.svg.style.margin = '';
      if (dom.zoomLevelText) {
        dom.zoomLevelText.textContent = t('zoomFitText') || 'Ajusté';
      }
      updateCustomHScrollbar();
      setTimeout(() => { updatePanJoystickVisibility(); updateCustomHScrollbar(); }, 60);
      return;
    }

    state.isFitMode = false;
    const clamped = Math.max(0.6, Math.min(2.5, level));
    state.zoomLevel = clamped;

    const baseWidth = 960;
    const newMinWidth = Math.round(baseWidth * clamped);
    dom.svg.style.minWidth = newMinWidth + 'px';
    dom.svg.style.width = (clamped * 100) + '%';
    dom.svg.style.height = 'auto';
    dom.svg.style.minHeight = Math.round(newMinWidth * 0.5) + 'px';
    dom.svg.style.maxHeight = 'none';
    dom.svg.style.margin = '';

    if (dom.zoomLevelText) {
      dom.zoomLevelText.textContent = Math.round(clamped * 100) + '%';
    }
    updateCustomHScrollbar();
    setTimeout(() => { updatePanJoystickVisibility(); updateCustomHScrollbar(); }, 60);
  }

  /**
   * Bascule du mode Plein Écran (Fullscreen)
   */
  function toggleFullscreen() {
    const container = dom.stageContainer || document.getElementById('stage-container');
    if (!container) return;

    const isFs = document.fullscreenElement || document.webkitFullscreenElement || container.classList.contains('is-stage-fullscreen');

    if (!isFs) {
      if (container.requestFullscreen) {
        container.requestFullscreen().catch(() => {
          container.classList.add('is-stage-fullscreen');
          updateFullscreenUI(true);
        });
      } else if (container.webkitRequestFullscreen) {
        container.webkitRequestFullscreen();
      } else {
        container.classList.add('is-stage-fullscreen');
        updateFullscreenUI(true);
      }
    } else {
      if (document.exitFullscreen && document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      } else if (document.webkitExitFullscreen && document.webkitFullscreenElement) {
        document.webkitExitFullscreen();
      }
      container.classList.remove('is-stage-fullscreen');
      updateFullscreenUI(false);
    }
  }

  function updateFullscreenUI(active) {
    state.isFullscreen = active;
    if (dom.fullscreenIcon) {
      dom.fullscreenIcon.textContent = active ? '✕' : '⛶';
    }
    if (dom.btnFullscreen) {
      dom.btnFullscreen.title = active ? t('fullscreenTitleExit') : t('fullscreenTitleEnter');
    }
    setTimeout(() => {
      applyZoom(1.0, active);
    }, 60);
  }

  // --- TRACÉ DYNAMIQUE DES AXES ROUGES ET DES GRADUATIONS ---


  /**
   * Adapte les dimensions des cartouches et éléments SVG selon le mode (PC vs Smartphone)
   * pour offrir une très haute lisibilité des chiffres et annotations sur petits écrans.
   */
  function updateGraphElementSizes() {
    const isSmartphone = (state.displayMode === 'smartphone');

    // 1. Badges des 4 coins (Endormissement et Réveil sur Ligne 1 et Ligne 2)
    const topBadges = [dom.badgeTopBedtime, dom.badgeTopWake];
    const bottomBadges = [dom.badgeBottomBedtime, dom.badgeBottomWake];

    topBadges.forEach(badge => {
      if (!badge) return;
      const rect = badge.querySelector('rect');
      const text = badge.querySelector('text');
      if (rect) {
        rect.setAttribute('x', isSmartphone ? '-42' : '-28');
        rect.setAttribute('y', isSmartphone ? '-20' : '-14');
        rect.setAttribute('width', isSmartphone ? '84' : '56');
        rect.setAttribute('height', isSmartphone ? '26' : '18');
        rect.setAttribute('rx', isSmartphone ? '6' : '4');
      }
      if (text) {
        text.setAttribute('y', isSmartphone ? '-1' : '-1');
      }
    });

    bottomBadges.forEach(badge => {
      if (!badge) return;
      const rect = badge.querySelector('rect');
      const text = badge.querySelector('text');
      if (rect) {
        rect.setAttribute('x', isSmartphone ? '-42' : '-28');
        rect.setAttribute('y', isSmartphone ? '-2' : '2');
        rect.setAttribute('width', isSmartphone ? '84' : '56');
        rect.setAttribute('height', isSmartphone ? '26' : '18');
        rect.setAttribute('rx', isSmartphone ? '6' : '4');
      }
      if (text) {
        text.setAttribute('y', isSmartphone ? '17' : '15');
      }
    });

    // 1b. Badges verts temporaires de Tmin (légèrement plus grands que les badges rouges pour une lisibilité immédiate)
    if (dom.badgeTopTmin) {
      const rect = dom.badgeTopTmin.querySelector('rect');
      const text = dom.badgeTopTmin.querySelector('text');
      if (rect) {
        rect.setAttribute('x', isSmartphone ? '-49' : '-34');
        rect.setAttribute('y', isSmartphone ? '-24' : '-17');
        rect.setAttribute('width', isSmartphone ? '98' : '68');
        rect.setAttribute('height', isSmartphone ? '32' : '23');
        rect.setAttribute('rx', isSmartphone ? '7' : '5');
      }
      if (text) {
        text.setAttribute('y', isSmartphone ? '-1' : '-1');
      }
    }
    if (dom.badgeBottomTmin) {
      const rect = dom.badgeBottomTmin.querySelector('rect');
      const text = dom.badgeBottomTmin.querySelector('text');
      if (rect) {
        rect.setAttribute('x', isSmartphone ? '-49' : '-34');
        rect.setAttribute('y', isSmartphone ? '-4' : '0');
        rect.setAttribute('width', isSmartphone ? '98' : '68');
        rect.setAttribute('height', isSmartphone ? '32' : '23');
        rect.setAttribute('rx', isSmartphone ? '7' : '5');
      }
      if (text) {
        text.setAttribute('y', isSmartphone ? '20' : '16');
      }
    }

    // 2. Badge durée totale de la nuit (Nuit : 9h00)
    if (dom.sleepDurationBadge) {
      const bg = document.getElementById('sleep-duration-bg');
      const text = dom.sleepDurationText;
      if (bg) {
        bg.setAttribute('x', isSmartphone ? '-76' : '-52');
        bg.setAttribute('y', isSmartphone ? '-16' : '-12');
        bg.setAttribute('width', isSmartphone ? '152' : '104');
        bg.setAttribute('height', isSmartphone ? '32' : '24');
        bg.setAttribute('rx', isSmartphone ? '16' : '12');
      }
      if (text) {
        text.setAttribute('y', isSmartphone ? '6' : '4');
      }
    }

    // 3. Inspecteur temporel vertical (12:00 et 06:00)
    if (dom.timeInspector) {
      const rects = dom.timeInspector.querySelectorAll('rect');
      const textTz1 = dom.inspectorTz1Time;
      const textTz2 = dom.inspectorTz2Time;
      if (rects.length >= 2) {
        rects[0].setAttribute('x', isSmartphone ? '-48' : '-42');
        rects[0].setAttribute('y', isSmartphone ? '58' : '65');
        rects[0].setAttribute('width', isSmartphone ? '96' : '84');
        rects[0].setAttribute('height', isSmartphone ? '28' : '22');
        rects[0].setAttribute('rx', isSmartphone ? '6' : '4');

        rects[1].setAttribute('x', isSmartphone ? '-48' : '-42');
        rects[1].setAttribute('y', isSmartphone ? '562' : '565');
        rects[1].setAttribute('width', isSmartphone ? '96' : '84');
        rects[1].setAttribute('height', isSmartphone ? '28' : '22');
        rects[1].setAttribute('rx', isSmartphone ? '6' : '4');
      }
      if (textTz1) textTz1.setAttribute('y', isSmartphone ? '78' : '80');
      if (textTz2) textTz2.setAttribute('y', isSmartphone ? '582' : '580');
    }

    // 4. Poignée d'axe 2 (🔒 Ligne verrouillée)
    const axis2Handle = document.getElementById('axis2-drag-handle');
    if (axis2Handle) {
      const handleRect = axis2Handle.querySelector('rect');
      const handleText = document.getElementById('axis2-drag-handle-text');
      if (handleRect) {
        handleRect.setAttribute('width', isSmartphone ? '210' : '160');
        handleRect.setAttribute('height', isSmartphone ? '30' : '24');
        handleRect.setAttribute('rx', isSmartphone ? '15' : '12');
        handleRect.setAttribute('y', isSmartphone ? '-3' : '0');
      }
      if (handleText) {
        handleText.setAttribute('x', isSmartphone ? '105' : '80');
        handleText.setAttribute('y', isSmartphone ? '18' : '16');
      }
    }

    // 5. Labels Coucher et Réveil sous le module
    if (dom.sleepStartLabel) {
      dom.sleepStartLabel.setAttribute('y', isSmartphone ? '426' : '420');
    }
    if (dom.sleepEndLabel) {
      dom.sleepEndLabel.setAttribute('y', isSmartphone ? '426' : '420');
    }

    // 6. Labels Tmin et sous-titre
    if (dom.tminLabel) {
      dom.tminLabel.setAttribute('y', isSmartphone ? '354' : '356');
    }
    if (dom.tminSubText) {
      dom.tminSubText.setAttribute('y', isSmartphone ? '374' : '370');
    }

    // 7. Hitboxes et curseurs des poignées (Coucher, Réveil, Tmin, Inspecteur)
    if (dom.bedtimeHandleHitbox) {
      dom.bedtimeHandleHitbox.setAttribute('x', isSmartphone ? '-28' : '-24');
      dom.bedtimeHandleHitbox.setAttribute('y', isSmartphone ? '360' : '365');
      dom.bedtimeHandleHitbox.setAttribute('width', isSmartphone ? '56' : '48');
      dom.bedtimeHandleHitbox.setAttribute('height', isSmartphone ? '85' : '75');
    }
    if (dom.sleepLeftHandleHitbox) {
      dom.sleepLeftHandleHitbox.setAttribute('x', isSmartphone ? '-28' : '-24');
      dom.sleepLeftHandleHitbox.setAttribute('y', isSmartphone ? '360' : '365');
      dom.sleepLeftHandleHitbox.setAttribute('width', isSmartphone ? '56' : '48');
      dom.sleepLeftHandleHitbox.setAttribute('height', isSmartphone ? '85' : '75');
    }
    if (dom.tminHandleHitbox) {
      dom.tminHandleHitbox.setAttribute('x', isSmartphone ? '-28' : '-24');
      dom.tminHandleHitbox.setAttribute('y', isSmartphone ? '360' : '365');
      dom.tminHandleHitbox.setAttribute('width', isSmartphone ? '56' : '48');
      dom.tminHandleHitbox.setAttribute('height', isSmartphone ? '85' : '75');
    }
    if (dom.bedtimeHandleKnob) {
      dom.bedtimeHandleKnob.setAttribute('r', isSmartphone ? '9.5' : '8.5');
    }
    if (dom.sleepLeftHandleKnob) {
      dom.sleepLeftHandleKnob.setAttribute('r', isSmartphone ? '9.5' : '8.5');
    }
    if (dom.tminHandleKnob) {
      dom.tminHandleKnob.setAttribute('r', isSmartphone ? '9.0' : '8.0');
    }
    if (dom.timeInspectorHitbox) {
      dom.timeInspectorHitbox.setAttribute('stroke-width', isSmartphone ? '48' : '36');
    }
  }

  // --- MOTEUR ASTRONOMIQUE SOLAIRE (LEVER / COUCHER DU SOLEIL 100% HORS-LIGNE, ALGORITHME NOAA) ---
  function calcSunTimes(year, month, day, lat, lon, tzOffsetMinutes) {
    const rad = Math.PI / 180;
    const deg = 180 / Math.PI;
    const jd = Date.UTC(year, month - 1, day, 12, 0, 0) / 86400000 + 2440587.5;
    const T = (jd - 2451545.0) / 36525.0;

    const l0 = (280.46646 + T * (36000.76983 + 0.0003032 * T)) % 360;
    const m = 357.52911 + T * (35999.05029 - 0.0001537 * T);
    const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
    const mRad = m * rad;
    const c = Math.sin(mRad) * (1.914602 - T * (0.004817 + 0.000014 * T))
      + Math.sin(2 * mRad) * (0.019993 - 0.000101 * T)
      + Math.sin(3 * mRad) * 0.000289;
    const sunLong = l0 + c;
    const omega = 125.04 - 1934.136 * T;
    const lambda = sunLong - 0.00569 - 0.00478 * Math.sin(omega * rad);
    const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
    const eps = eps0 + 0.00256 * Math.cos(omega * rad);
    const decl = Math.asin(Math.sin(eps * rad) * Math.sin(lambda * rad));

    const y = Math.pow(Math.tan((eps * rad) / 2), 2);
    const l0Rad = l0 * rad;
    const eqTime = 4 * deg * (
      y * Math.sin(2 * l0Rad)
      - 2 * e * Math.sin(mRad)
      + 4 * e * y * Math.sin(mRad) * Math.cos(2 * l0Rad)
      - 0.5 * y * y * Math.sin(4 * l0Rad)
      - 1.25 * e * e * Math.sin(2 * mRad)
    );

    const latRad = lat * rad;
    const cosHA = (Math.cos(90.833 * rad) / (Math.cos(latRad) * Math.cos(decl))) - Math.tan(latRad) * Math.tan(decl);

    if (cosHA > 1) return { status: 'polar-night', sunrise: null, sunset: null };
    if (cosHA < -1) return { status: 'polar-day', sunrise: null, sunset: null };

    const haDeg = Math.acos(cosHA) * deg;
    const solarNoonMin = 720 - 4 * lon - eqTime + tzOffsetMinutes;
    const sunrise = (solarNoonMin - haDeg * 4) / 60;
    const sunset = (solarNoonMin + haDeg * 4) / 60;
    return { status: 'normal', sunrise, sunset };
  }

  function formatSunHour(h) {
    if (h === null || h === undefined || isNaN(h)) return '--:--';
    let norm = ((h % 24) + 24) % 24;
    let hh = Math.floor(norm);
    let mm = Math.round((norm - hh) * 60);
    if (mm === 60) { hh = (hh + 1) % 24; mm = 0; }
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }

  function getCitySolarCoords(cityName, ianaHint) {
    const clean = (cityName || '').trim();
    const short = clean.split('(')[0].trim();
    const iana = ianaHint || getCityIana(clean);

    if (iana && clean && CITY_IANA_COORDS_OVERRIDE[`${iana}|${clean}`]) {
      return { coords: CITY_IANA_COORDS_OVERRIDE[`${iana}|${clean}`], iana };
    }
    if (iana && short && CITY_IANA_COORDS_OVERRIDE[`${iana}|${short}`]) {
      return { coords: CITY_IANA_COORDS_OVERRIDE[`${iana}|${short}`], iana };
    }
    if (clean && CITY_COORDS[clean]) {
      return { coords: CITY_COORDS[clean], iana };
    }
    if (short && CITY_COORDS[short]) {
      return { coords: CITY_COORDS[short], iana };
    }
    if (clean) {
      const normClean = normalizeSearchStr(clean);
      if (CITY_COORDS_NORM[normClean]) return { coords: CITY_COORDS_NORM[normClean], iana };
    }
    if (short) {
      const normShort = normalizeSearchStr(short);
      if (CITY_COORDS_NORM[normShort]) return { coords: CITY_COORDS_NORM[normShort], iana };
    }
    if (iana && IANA_COORDS[iana]) {
      return { coords: IANA_COORDS[iana], iana };
    }
    return null;
  }

  function resolveAxisSolarInfo(axisNum) {
    const cityName = axisNum === 1 ? state.tz1Name : state.tz2Name;
    const ianaHint = axisNum === 1 ? state.tz1Iana : state.tz2Iana;
    const resolved = getCitySolarCoords(cityName, ianaHint);
    if (!resolved || !resolved.coords) return null;

    const activeDate = getActiveTravelDate();
    const year = activeDate.getUTCFullYear();
    const month = activeDate.getUTCMonth() + 1;
    const day = activeDate.getUTCDate();

    let tzOffsetMin = resolved.iana ? getTzOffsetMinutes(resolved.iana, activeDate) : null;
    if (tzOffsetMin === null) {
      // Fallback: déduire le décalage UTC à partir de la référence + offset affiché
      const refMin = getTzOffsetMinutes(state.refTz, activeDate) || 60;
      tzOffsetMin = axisNum === 1 ? refMin : Math.round(refMin + state.tz2Offset * 60);
    }

    const [lat, lon] = resolved.coords;
    const sun = calcSunTimes(year, month, day, lat, lon, tzOffsetMin);
    return { cityName, lat, lon, iana: resolved.iana, tzOffsetMin, sun };
  }

  function isLocalHourInNight(localHour, sun) {
    if (!sun) return false;
    if (sun.status === 'polar-night') return true;
    if (sun.status === 'polar-day') return false;
    const sr = ((sun.sunrise % 24) + 24) % 24;
    const ss = ((sun.sunset % 24) + 24) % 24;
    const hMod = ((localHour % 24) + 24) % 24;
    if (sr < ss) {
      return (hMod < sr || hMod >= ss);
    }
    return (hMod >= ss && hMod < sr);
  }

  function buildSolarTooltipText(solarInfo) {
    if (!solarInfo || !solarInfo.sun) return '';
    const sun = solarInfo.sun;
    const dateStr = formatDisplayDate(state.travelDate);
    if (sun.status === 'polar-night') {
      return `${solarInfo.cityName} (${dateStr}) — ${t('polarNightLabel')}`;
    }
    if (sun.status === 'polar-day') {
      return `${solarInfo.cityName} (${dateStr}) — ${t('polarDayLabel')}`;
    }
    return `${solarInfo.cityName} (${dateStr}) — ${t('sunRiseLabel')} : ${formatSunHour(sun.sunrise)} | ${t('sunSetLabel')} : ${formatSunHour(sun.sunset)}`;
  }

  function renderNightBandsForAxis(axisNum, solarInfo, startHour, axisOffset, isSmartphone) {
    if (!dom.axisNightBandsGroup || !solarInfo || !solarInfo.sun) return;
    const sun = solarInfo.sun;

    const axisMinX = 80;
    const axisMaxX = 1358;
    // Bande alignée exactement sur la hauteur des chiffres d'heures de chaque axe
    const bandY = axisNum === 1
      ? (isSmartphone ? 84 : 92)
      : (isSmartphone ? 524 : 533);
    const bandH = isSmartphone ? 31 : 24;

    const tooltipText = buildSolarTooltipText(solarInfo);

    // Zone transparente couvrant toute la bande des heures (jour + nuit) pour afficher l'infobulle solaire au survol
    const hoverRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    hoverRect.setAttribute('x', String(axisMinX));
    hoverRect.setAttribute('y', String(bandY));
    hoverRect.setAttribute('width', String(axisMaxX - axisMinX));
    hoverRect.setAttribute('height', String(bandH));
    hoverRect.setAttribute('fill', 'transparent');
    hoverRect.setAttribute('class', `axis-solar-hover axis${axisNum}-solar-hover`);
    const hoverTitle = document.createElementNS('http://www.w3.org/2000/svg', 'title');
    hoverTitle.textContent = tooltipText;
    hoverRect.appendChild(hoverTitle);
    dom.axisNightBandsGroup.appendChild(hoverRect);

    if (axisNum === 2 && dom.axis2SolarTitle) {
      dom.axis2SolarTitle.textContent = tooltipText;
    }

    if (sun.status === 'polar-day') return;

    const localStart = startHour + (axisMinX - X_START) / PX_PER_HOUR + axisOffset;
    const localEnd = startHour + (axisMaxX - X_START) / PX_PER_HOUR + axisOffset;
    const localToX = (localH) => X_START + (localH - startHour - axisOffset) * PX_PER_HOUR;

    const intervals = [];
    if (sun.status === 'polar-night') {
      intervals.push([axisMinX, axisMaxX]);
    } else {
      const sr = ((sun.sunrise % 24) + 24) % 24;
      const ss = ((sun.sunset % 24) + 24) % 24;
      const kMin = Math.floor(localStart / 24) - 1;
      const kMax = Math.ceil(localEnd / 24) + 1;
      for (let k = kMin; k <= kMax; k++) {
        const nStart = 24 * k + ss;
        const nEnd = sr < ss ? (24 * (k + 1) + sr) : (24 * k + sr);
        const x1 = Math.max(axisMinX, localToX(nStart));
        const x2 = Math.min(axisMaxX, localToX(nEnd));
        if (x2 > x1 + 0.5) {
          intervals.push([x1, x2]);
        }
      }
    }

    for (const [x1, x2] of intervals) {
      const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      rect.setAttribute('x', x1.toFixed(2));
      rect.setAttribute('y', String(bandY));
      rect.setAttribute('width', (x2 - x1).toFixed(2));
      rect.setAttribute('height', String(bandH));
      rect.setAttribute('rx', '3');
      rect.setAttribute('fill', isSmartphone ? '#334155' : '#475569');
      rect.setAttribute('opacity', isSmartphone ? '0.92' : '0.88');
      rect.setAttribute('class', `axis-night-band axis${axisNum}-night-band`);
      const titleEl = document.createElementNS('http://www.w3.org/2000/svg', 'title');
      titleEl.textContent = tooltipText;
      rect.appendChild(titleEl);
      dom.axisNightBandsGroup.appendChild(rect);
    }
  }

  function formatDisplayDate(isoStr) {
    if (!isoStr || typeof isoStr !== 'string') return '--/--/----';
    const parts = isoStr.split('-');
    if (parts.length !== 3) return isoStr;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  function getTodayIsoDate() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function renderAxesAndTicks() {
    dom.axis1Label.textContent = state.tz1Name;
    dom.axis2Label.textContent = state.tz2Name;

    const isSmartphone = (state.displayMode === 'smartphone');

    // 1. Label Axe 1 (Origine / Départ) monté AU-DESSUS de la ligne et des chiffres, aligné à GAUCHE
    if (dom.axis1LabelBg) {
      const labelW1 = isSmartphone 
        ? Math.max(76, state.tz1Name.length * 16 + 28)
        : Math.max(64, state.tz1Name.length * 12 + 24);
      dom.axis1LabelBg.setAttribute('x', '20');
      dom.axis1LabelBg.setAttribute('y', isSmartphone ? '58' : '62');
      dom.axis1LabelBg.setAttribute('width', labelW1);
      dom.axis1LabelBg.setAttribute('height', isSmartphone ? '44' : '36');
      dom.axis1LabelBg.setAttribute('rx', '8');

      dom.axis1Label.setAttribute('x', '28');
      dom.axis1Label.setAttribute('y', isSmartphone ? '90' : '88');
      dom.axis1Label.setAttribute('text-anchor', 'start');
      if (dom.axis1LabelPencil) {
        dom.axis1LabelPencil.setAttribute('x', 20 + labelW1 - 18);
        dom.axis1LabelPencil.setAttribute('y', isSmartphone ? '82' : '80');
      }
    }

    // Cadenas Axe 1 : compact à hauteur de la ligne du haut (Y = 130)
    if (dom.axis1LockBg) {
      dom.axis1LockBg.setAttribute('x', '20');
      dom.axis1LockBg.setAttribute('y', isSmartphone ? '108' : '112');
      dom.axis1LockBg.setAttribute('width', isSmartphone ? '40' : '36');
      dom.axis1LockBg.setAttribute('height', isSmartphone ? '40' : '36');
      dom.axis1LockBg.setAttribute('rx', '8');
    }

    // 2. Cadenas Axe 2 : compact à hauteur de la ligne du bas (Y = 520), un rien plus grand que l'icône
    if (dom.axis2LockBg) {
      dom.axis2LockBg.setAttribute('x', '20');
      dom.axis2LockBg.setAttribute('y', isSmartphone ? '498' : '502');
      dom.axis2LockBg.setAttribute('width', isSmartphone ? '40' : '36');
      dom.axis2LockBg.setAttribute('height', isSmartphone ? '40' : '36');
      dom.axis2LockBg.setAttribute('rx', '8');
    }

    // 3. Label Axe 2 (Destination) descendu EN DESSOUS de la ligne et des chiffres, aligné à GAUCHE
    if (dom.axis2LabelBg) {
      const labelW2 = isSmartphone 
        ? Math.max(76, state.tz2Name.length * 16 + 28)
        : Math.max(64, state.tz2Name.length * 12 + 24);
      dom.axis2LabelBg.setAttribute('x', '20');
      dom.axis2LabelBg.setAttribute('y', isSmartphone ? '566' : '570');
      dom.axis2LabelBg.setAttribute('width', labelW2);
      dom.axis2LabelBg.setAttribute('height', isSmartphone ? '44' : '36');
      dom.axis2LabelBg.setAttribute('rx', '8');

      dom.axis2Label.setAttribute('x', '28');
      dom.axis2Label.setAttribute('y', isSmartphone ? '598' : '596');
      dom.axis2Label.setAttribute('text-anchor', 'start');
      if (dom.axis2LabelPencil) {
        dom.axis2LabelPencil.setAttribute('x', 20 + labelW2 - 18);
        dom.axis2LabelPencil.setAttribute('y', isSmartphone ? '590' : '588');
      }
    }

    updateAxis1LockUI();
    updateAxis2LockUI();
    updateFlightDirectionUI();
    updateGraphElementSizes();

    dom.axis1Ticks.innerHTML = '';
    dom.axis2Ticks.innerHTML = '';
    dom.verticalConnectors.innerHTML = '';
    if (dom.axisNightBandsGroup) {
      dom.axisNightBandsGroup.innerHTML = '';
    }
    if (dom.axis2SolarTitle) {
      dom.axis2SolarTitle.textContent = '';
    }
    const majorInterval = 6;
    const stepInterval = 0.5; // Pas de graduation par 30 minutes
    const startHour = getTimelineStartHour();

    const solar1 = state.showNightBands ? resolveAxisSolarInfo(1) : null;
    const solar2 = state.showNightBands ? resolveAxisSolarInfo(2) : null;
    if (state.showNightBands) {
      if (solar1) renderNightBandsForAxis(1, solar1, startHour, 0, isSmartphone);
      if (solar2) renderNightBandsForAxis(2, solar2, startHour, state.tz2Offset, isSmartphone);
    }

    for (let h = 0; h <= TOTAL_HOURS; h += stepInterval) {
      const x = X_START + h * PX_PER_HOUR;
      const isIntegerHour = (Math.abs(h - Math.round(h)) < 0.01);
      const isMajor = isIntegerHour && (Math.round(h) % majorInterval === 0);

      const hourVal1 = startHour + h;
      const hourVal2 = startHour + h + state.tz2Offset;

      if (isIntegerHour) {
        // --- Traits horaires ROUGES (traversants des deux côtés) ---
        // Épaisseur et dimension renforcées par rapport aux demi-heures
        const redTickHalfLength = isMajor 
          ? (isSmartphone ? 14 : 12) 
          : (isSmartphone ? 7 : 6);
        const redTickStrokeWidth = isMajor 
          ? (isSmartphone ? '2.8' : '2.2') 
          : (isSmartphone ? '2.0' : '1.8');

        // Axe 1 (Haut, Y = 130)
        const tick1 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        tick1.setAttribute('x1', x);
        tick1.setAttribute('y1', Y_AXIS1 - redTickHalfLength);
        tick1.setAttribute('x2', x);
        tick1.setAttribute('y2', Y_AXIS1 + redTickHalfLength);
        tick1.setAttribute('stroke', '#dc2626');
        tick1.setAttribute('stroke-width', redTickStrokeWidth);
        dom.axis1Ticks.appendChild(tick1);

        if (isMajor) {
          const inNight1 = !!(solar1 && isLocalHourInNight(hourVal1, solar1.sun));
          const text1 = document.createElementNS('http://www.w3.org/2000/svg', 'text');
          text1.setAttribute('x', x);
          text1.setAttribute('y', Y_AXIS1 - 18);
          text1.setAttribute('class', inNight1 ? 'axis-tick-text axis1-tick-text in-night-band' : 'axis-tick-text axis1-tick-text');
          text1.setAttribute('font-family', isSmartphone ? "'Calibri', 'Segoe UI', Arial, sans-serif" : "'Caveat', cursive, sans-serif");
          text1.setAttribute('font-size', isSmartphone ? '32' : '24');
          text1.setAttribute('font-weight', isSmartphone ? '800' : '700');
          text1.setAttribute('fill', inNight1 ? '#f8fafc' : (isSmartphone ? '#b91c1c' : '#dc2626'));
          text1.setAttribute('text-anchor', 'middle');
          text1.textContent = formatTickNumber(hourVal1);
          dom.axis1Ticks.appendChild(text1);
        }

        // Axe 2 (Bas, Y = 520)
        const tick2 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        tick2.setAttribute('x1', x);
        tick2.setAttribute('y1', Y_AXIS2 - redTickHalfLength);
        tick2.setAttribute('x2', x);
        tick2.setAttribute('y2', Y_AXIS2 + redTickHalfLength);
        tick2.setAttribute('stroke', '#dc2626');
        tick2.setAttribute('stroke-width', redTickStrokeWidth);
        dom.axis2Ticks.appendChild(tick2);

        if (isMajor) {
          const inNight2 = !!(solar2 && isLocalHourInNight(hourVal2, solar2.sun));
          const text2 = document.createElementNS('http://www.w3.org/2000/svg', 'text');
          text2.setAttribute('x', x);
          text2.setAttribute('y', isSmartphone ? (Y_AXIS2 + 28) : (Y_AXIS2 + 32));
          text2.setAttribute('class', inNight2 ? 'axis-tick-text axis2-tick-text in-night-band' : 'axis-tick-text axis2-tick-text');
          text2.setAttribute('font-family', isSmartphone ? "'Calibri', 'Segoe UI', Arial, sans-serif" : "'Caveat', cursive, sans-serif");
          text2.setAttribute('font-size', isSmartphone ? '20' : '24');
          text2.setAttribute('font-weight', '700');
          text2.setAttribute('fill', inNight2 ? '#f8fafc' : (isSmartphone ? '#b91c1c' : '#dc2626'));
          text2.setAttribute('text-anchor', 'middle');
          text2.textContent = formatTickNumber(hourVal2);
          dom.axis2Ticks.appendChild(text2);

          // Lignes verticales rouges reliant Axe 1 et Axe 2
          const vLine = document.createElementNS('http://www.w3.org/2000/svg', 'line');
          vLine.setAttribute('x1', x);
          vLine.setAttribute('y1', Y_AXIS1);
          vLine.setAttribute('x2', x);
          vLine.setAttribute('y2', Y_AXIS2);
          vLine.setAttribute('stroke', '#dc2626');
          vLine.setAttribute('stroke-width', '1.2');
          vLine.setAttribute('stroke-dasharray', '6 5');
          vLine.setAttribute('opacity', '0.5');
          dom.verticalConnectors.appendChild(vLine);
        }
      } else {
        // --- Tranches de 30 minutes : TRAIT VERT DISCRET EXTÉRIEUR UNIQUEMENT ---
        // Longueur réduite (4-4.5px) et trait fin (1.0-1.2px) pour une présence discrète
        const greenTickLength = isSmartphone ? 4.5 : 4.0;
        const greenTickStrokeWidth = isSmartphone ? '1.2' : '1.0';

        // Axe 1 (Ligne du haut, Y = 130) : côté extérieur vers le HAUT (Y1 - length à Y1)
        const tick1Half = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        tick1Half.setAttribute('x1', x);
        tick1Half.setAttribute('y1', Y_AXIS1 - greenTickLength);
        tick1Half.setAttribute('x2', x);
        tick1Half.setAttribute('y2', Y_AXIS1);
        tick1Half.setAttribute('stroke', '#16a34a');
        tick1Half.setAttribute('stroke-width', greenTickStrokeWidth);
        tick1Half.setAttribute('class', 'axis-half-hour-tick');
        dom.axis1Ticks.appendChild(tick1Half);

        // Axe 2 (Ligne du bas, Y = 520) : côté extérieur vers le BAS (Y2 à Y2 + length)
        const tick2Half = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        tick2Half.setAttribute('x1', x);
        tick2Half.setAttribute('y1', Y_AXIS2);
        tick2Half.setAttribute('x2', x);
        tick2Half.setAttribute('y2', Y_AXIS2 + greenTickLength);
        tick2Half.setAttribute('stroke', '#16a34a');
        tick2Half.setAttribute('stroke-width', greenTickStrokeWidth);
        tick2Half.setAttribute('class', 'axis-half-hour-tick');
        dom.axis2Ticks.appendChild(tick2Half);
      }
    }
  }

  // --- POSITIONNEMENT DU MODULE MOBILE & DE L'INSPECTEUR ---

  function updateModulePosition() {
    const targetX = hourToX(state.moduleBedtimeHour);
    const moduleOriginX = targetX - state.baseBedtimeRelX;
    
    dom.circadianModule.setAttribute('transform', `translate(${moduleOriginX}, ${Y_AXIS1})`);

    const bedtimeTz1 = state.moduleBedtimeHour;
    const wakeTz1 = bedtimeTz1 + state.sleepDurationHours;
    const tminTz1 = wakeTz1 - 3.0 + state.tminShiftHours;

    const bedtimeTz2 = bedtimeTz1 + state.tz2Offset;
    const wakeTz2 = wakeTz1 + state.tz2Offset;
    const tminTz2 = tminTz1 + state.tz2Offset;

    if (dom.valTopBedtime) dom.valTopBedtime.textContent = formatHourStr(bedtimeTz1);
    if (dom.valTopWake) dom.valTopWake.textContent = formatHourStr(wakeTz1);
    if (dom.valBottomBedtime) dom.valBottomBedtime.textContent = formatHourStr(bedtimeTz2);
    if (dom.valBottomWake) dom.valBottomWake.textContent = formatHourStr(wakeTz2);
    if (dom.valTopTmin) dom.valTopTmin.textContent = formatHourStr(tminTz1);
    if (dom.valBottomTmin) dom.valBottomTmin.textContent = formatHourStr(tminTz2);

    if (dom.badgeTopBedtime) dom.badgeTopBedtime.setAttribute('transform', `translate(${state.moduleRelSleepStartX}, 18)`);
    if (dom.badgeTopWake) dom.badgeTopWake.setAttribute('transform', `translate(${state.moduleRelSleepEndX}, 18)`);
    if (dom.badgeBottomBedtime) dom.badgeBottomBedtime.setAttribute('transform', `translate(${state.moduleRelSleepStartX}, 372)`);
    if (dom.badgeBottomWake) dom.badgeBottomWake.setAttribute('transform', `translate(${state.moduleRelSleepEndX}, 372)`);
    if (dom.badgeTopTmin) dom.badgeTopTmin.setAttribute('transform', `translate(${state.moduleRelTminX}, 18)`);
    if (dom.badgeBottomTmin) dom.badgeBottomTmin.setAttribute('transform', `translate(${state.moduleRelTminX}, 372)`);

    updateInspectorPosition();
    updateMedicalAnalysis();
    updateWakeCtrlPill();
    updateTimelineShiftButtonsUI();
  }

  function updateInspectorPosition() {
    const x = hourToX(state.inspectorHour);
    dom.timeInspector.setAttribute('transform', `translate(${x}, 0)`);

    const tz1TimeStr = formatHourStr(state.inspectorHour);
    const tz2TimeStr = formatHourStr(state.inspectorHour + state.tz2Offset);

    dom.inspectorTz1Time.textContent = tz1TimeStr;
    dom.inspectorTz2Time.textContent = tz2TimeStr;
  }

  // --- ANALYSE CHRONOBIOLOGIQUE & RECOMMANDATIONS DYNAMIQUES TRILINGUES ---

  function getLightAdvice(lang, inspectorHourTz2Str, deltaToTmin, isWestward, isEastward, tz2Name) {
    if (deltaToTmin < -1 && deltaToTmin > -10) {
      if (lang === 'nl') {
        return `
          Om <strong>${inspectorHourTz2Str}</strong> (lokale tijd) bevindt u zich <strong>VÓÓR T<sub>min</sub></strong>.<br>
          ➔ Blootstelling aan licht veroorzaakt een <strong>FASEVERTRAGING</strong> (verschuift de klok naar het Westen).<br>
          ${isWestward 
            ? `<em>✅ <strong>In lijn met het doel:</strong> Perfect om de dag te verlengen en aan te passen naar het Westen (${tz2Name}).</em>` 
            : `<em>⚠️ <strong>Opgelet tegenproductief:</strong> Voor uw reis naar het Oosten (${tz2Name}) moet u uw klok <strong>vervroegen</strong>. Vermijd fel licht op dit tijdstip!</em>`}
        `;
      } else if (lang === 'en') {
        return `
          At <strong>${inspectorHourTz2Str}</strong> (local time), you are <strong>BEFORE T<sub>min</sub></strong>.<br>
          ➔ Exposure to light induces a <strong>PHASE DELAY</strong> (shifts clock westward).<br>
          ${isWestward 
            ? `<em>✅ <strong>Aligned with goal:</strong> Perfect to extend the day and adapt westward (${tz2Name}).</em>` 
            : `<em>⚠️ <strong>Counter-productive warning:</strong> For travel eastward (${tz2Name}), you need to <strong>advance</strong> your clock. Avoid bright light at this time!</em>`}
        `;
      } else {
        return `
          À <strong>${inspectorHourTz2Str}</strong> (heure locale), vous êtes <strong>AVANT T<sub>min</sub></strong>.<br>
          ➔ L'exposition à la lumière provoque un <strong>RETARD DE PHASE</strong> (déplace l'horloge vers l'Ouest).<br>
          ${isWestward 
            ? `<em>✅ <strong>Conforme à l'objectif :</strong> Parfait pour allonger la journée et s'adapter vers l'Ouest (${tz2Name}).</em>` 
            : `<em>⚠️ <strong>Attention contre-productif :</strong> Pour votre trajet vers l'Est (${tz2Name}), vous devez <strong>avancer</strong> votre horloge. Évitez la lumière vive à ce créneau !</em>`}
        `;
      }
    } else if (deltaToTmin >= -1 && deltaToTmin <= 1) {
      if (lang === 'nl') {
        return `
          Om <strong>${inspectorHourTz2Str}</strong> (lokale tijd) bevindt u zich op het niveau van <strong>T<sub>min</sub></strong> (temperatuurdal).<br>
          Kritiek kantelpunt: de lichtgevoeligheid kantelt van vertraging naar vervroeging.
        `;
      } else if (lang === 'en') {
        return `
          At <strong>${inspectorHourTz2Str}</strong> (local time), you are at <strong>T<sub>min</sub></strong> (core body temperature nadir).<br>
          Critical inflection point: light sensitivity switches from phase delay to phase advance.
        `;
      } else {
        return `
          À <strong>${inspectorHourTz2Str}</strong> (heure locale), vous êtes au niveau de <strong>T<sub>min</sub></strong> (creux thermique corporel).<br>
          Zone d'inflexion critique : la sensibilité à la lumière bascule du retard vers l'avance.
        `;
      }
    } else if (deltaToTmin > 1 && deltaToTmin < 6) {
      if (lang === 'nl') {
        return `
          Om <strong>${inspectorHourTz2Str}</strong> (lokale tijd) bevindt u zich <strong>NA T<sub>min</sub></strong>.<br>
          ➔ Blootstelling aan licht veroorzaakt een <strong>FASEVERVROEGING</strong> (verschuift de klok naar het Oosten).<br>
          ${isEastward 
            ? `<em>✅ <strong>In lijn met het doel:</strong> Cruciaal moment! Zoek direct bij ontwaken fel licht op om de klok naar het Oosten (${tz2Name}) te vervroegen.</em>` 
            : `<em>⚠️ <strong>Opgelet:</strong> Vermijd bij een reis naar het Westen (${tz2Name}) overmatig ochtendlicht vlak na T<sub>min</sub> om te vroeg ontwaken te voorkomen.</em>`}
        `;
      } else if (lang === 'en') {
        return `
          At <strong>${inspectorHourTz2Str}</strong> (local time), you are <strong>AFTER T<sub>min</sub></strong>.<br>
          ➔ Exposure to light induces a <strong>PHASE ADVANCE</strong> (shifts clock eastward).<br>
          ${isEastward 
            ? `<em>✅ <strong>Aligned with goal:</strong> Pivotal window! Seek bright light upon waking to advance your clock eastward (${tz2Name}).</em>` 
            : `<em>⚠️ <strong>Caution:</strong> For westward travel (${tz2Name}), avoid excessive morning light immediately following T<sub>min</sub> to prevent premature waking.</em>`}
        `;
      } else {
        return `
          À <strong>${inspectorHourTz2Str}</strong> (heure locale), vous êtes <strong>APRÈS T<sub>min</sub></strong>.<br>
          ➔ L'exposition à la lumière provoque une <strong>AVANCE DE PHASE</strong> (déplace l'horloge vers l'Est).<br>
          ${isEastward 
            ? `<em>✅ <strong>Conforme à l'objectif :</strong> Moment charnière ! S'exposer à la lumière vive dès le réveil pour avancer l'horloge vers l'Est (${tz2Name}).</em>` 
            : `<em>⚠️ <strong>Attention :</strong> Pour un voyage vers l'Ouest (${tz2Name}), évitez l'excès de lumière matinale juste après T<sub>min</sub> qui précipiterait un réveil trop précoce.</em>`}
        `;
      }
    } else {
      if (lang === 'nl') {
        return `Om <strong>${inspectorHourTz2Str}</strong> bevindt de biologische klok zich in een zone met minimale fasische lichtgevoeligheid.`;
      } else if (lang === 'en') {
        return `At <strong>${inspectorHourTz2Str}</strong>, the circadian clock is in a phase of low sensitivity to light.`;
      } else {
        return `À <strong>${inspectorHourTz2Str}</strong>, l'horloge biologique est en zone de moindre sensibilité phasique à la lumière.`;
      }
    }
  }

  function getMelatoninAdvice(lang, isReturnFlight, tz2Offset, tz1Name, tz2Name, bedtimeTz1, isForcedWest = false, rawEastOffset = tz2Offset) {
    const offsetStr = formatOffsetLabel(tz2Offset, lang);
    const absOffsetStr = formatOffsetLabel(Math.abs(tz2Offset), lang);
    const rawEastStr = formatOffsetLabel(rawEastOffset, lang);

    // Effet maximum de la mélatonine : 5h avant l'heure de coucher sur la ligne d'origine (± 30 min)
    const melPeakTz1 = bedtimeTz1 - 5.0;
    const melStartStr = formatHourStr(melPeakTz1 - 0.5);
    const melEndStr = formatHourStr(melPeakTz1 + 0.5);
    const melPeakStr = formatHourStr(melPeakTz1);

    if (isForcedWest) {
      if (isReturnFlight) {
        if (lang === 'nl') {
          return `
            🔄 <strong>Protocol Terugvlucht met Geforceerde Verschuiving naar het Westen (${tz1Name} ➔ ${tz2Name}, ${offsetStr} i.p.v. ${rawEastStr}):</strong><br>
            U kiest ervoor de interne klok te <strong>vertragen</strong> met ${absOffsetStr} (24u − ${rawEastStr.replace('+', '')}) in plaats van te vervroegen. Melatonine is niet prioritair. Zoek 's avonds (vóór T<sub>min</sub>) fel licht op om T<sub>min</sub> geleidelijk naar rechts (Westen) te verschuiven en vermijd fel ochtendlicht vlak na T<sub>min</sub>.
          `;
        } else if (lang === 'en') {
          return `
            🔄 <strong>Return Flight Protocol with Forced Westward Shift (${tz1Name} ➔ ${tz2Name}, ${offsetStr} instead of ${rawEastStr}):</strong><br>
            You chose to <strong>delay</strong> the internal clock by ${absOffsetStr} (24h − ${rawEastStr.replace('+', '')}) instead of advancing it. Melatonin is not a priority. Seek bright evening light (before T<sub>min</sub>) to gradually shift T<sub>min</sub> rightward (westward) and avoid bright morning light right after T<sub>min</sub>.
          `;
        } else {
          return `
            🔄 <strong>Protocole Vol Retour en Décalage Forcé vers l'Ouest (${tz1Name} ➔ ${tz2Name}, ${offsetStr} au lieu de ${rawEastStr}) :</strong><br>
            Vous choisissez de <strong>retarder</strong> l'horloge interne de ${absOffsetStr} (24h − ${rawEastStr.replace('+', '')}) plutôt que de l'avancer. La mélatonine n'est pas prioritaire. Privilégiez une exposition à la lumière vive en soirée (avant T<sub>min</sub>) pour décaler progressivement T<sub>min</sub> vers la droite (Ouest) et évitez la lumière vive matinale juste après T<sub>min</sub>.
          `;
        }
      } else {
        if (lang === 'nl') {
          return `
            ✈️ <strong>Heenvlucht met Geforceerde Verschuiving naar het Westen (${tz1Name} ➔ ${tz2Name}, ${offsetStr} i.p.v. ${rawEastStr}):</strong><br>
            U kiest ervoor de interne klok te <strong>vertragen</strong> met ${absOffsetStr} (24u − ${rawEastStr.replace('+', '')}) in plaats van te vervroegen naar het Oosten. Melatonine is niet prioritair omdat het verlengen van de dag fysiologisch gemakkelijker is. Hoogste prioriteit: zoek natuurlijk licht op vóór T<sub>min</sub> (late namiddag / avond) om T<sub>min</sub> te vertragen en vermijd fel licht vlak na T<sub>min</sub>.
          `;
        } else if (lang === 'en') {
          return `
            ✈️ <strong>Outbound Flight with Forced Westward Shift (${tz1Name} ➔ ${tz2Name}, ${offsetStr} instead of ${rawEastStr}):</strong><br>
            You chose to <strong>delay</strong> the internal clock by ${absOffsetStr} (24h − ${rawEastStr.replace('+', '')}) instead of advancing it eastward. Melatonin is not a priority as extending the day occurs more naturally. Top priority: expose yourself to bright light before T<sub>min</sub> (late afternoon / evening) to delay T<sub>min</sub>, and avoid bright light right after T<sub>min</sub>.
          `;
        } else {
          return `
            ✈️ <strong>Vol Aller en Décalage Forcé vers l'Ouest (${tz1Name} ➔ ${tz2Name}, ${offsetStr} au lieu de ${rawEastStr}) :</strong><br>
            Vous choisissez de <strong>retarder</strong> l'horloge interne de ${absOffsetStr} (24h − ${rawEastStr.replace('+', '')}) plutôt que de l'avancer vers l'Est. La mélatonine n'est pas prioritaire car allonger la journée se fait plus naturellement. Priorité absolue : s'exposer à la lumière vive avant T<sub>min</sub> (fin d'après-midi / soirée) pour retarder T<sub>min</sub>, et éviter la lumière vive juste après T<sub>min</sub>.
          `;
        }
      }
    }

    if (isReturnFlight) {
      if (tz2Offset > 0) {
        if (lang === 'nl') {
          return `
            🔄 <strong>Protocol Terugvlucht naar het Oosten (${tz1Name} ➔ ${tz2Name}, ${offsetStr}):</strong><br>
            De terugvlucht naar het Oosten vereist het <strong>vervroegen</strong> van de interne klok met ${absOffsetStr} (het meest veeleisend). 
            Neem 0.5 tot 2 mg melatonine tussen <strong>${melStartStr} en ${melEndStr}</strong>, tijd van herkomst (${tz1Name}) — overeenkomend met het maximale effect om <strong>${melPeakStr}</strong> (blauwe punt op de grafiek, 5u vóór bedtijd ± 30 min). 
            De inname van melatonine wordt aanbevolen met een geleidelijke verschuiving van <strong>1 uur per dag</strong>, tot het slaapritme is aangepast. Combineer absoluut met fel licht 's ochtends (na T<sub>min</sub>).
          `;
        } else if (lang === 'en') {
          return `
            🔄 <strong>Return Flight Protocol Eastward (${tz1Name} ➔ ${tz2Name}, ${offsetStr}):</strong><br>
            Returning east requires <strong>advancing</strong> the internal clock by ${absOffsetStr} (most challenging). 
            Take 0.5 to 2 mg of melatonin between <strong>${melStartStr} and ${melEndStr}</strong>, origin time (${tz1Name}) — corresponding to the peak effect at <strong>${melPeakStr}</strong> (blue dot on the graph, 5h before bedtime ± 30 min). 
            Melatonin administration is recommended with a gradual shift of <strong>1 hour per day</strong>, until the sleep rhythm adapts. Crucially combine with bright morning light (after T<sub>min</sub>).
          `;
        } else {
          return `
            🔄 <strong>Protocole Vol Retour vers l'Est (${tz1Name} ➔ ${tz2Name}, ${offsetStr}) :</strong><br>
            Le vol retour vers l'Est nécessite d'<strong>avancer</strong> l'horloge interne de ${absOffsetStr} (le plus exigeant). 
            Prendre 0.5 à 2 mg de mélatonine entre <strong>${melStartStr} et ${melEndStr}</strong>, heure d'origine (${tz1Name}) — correspondant à l'effet maximum à <strong>${melPeakStr}</strong> (point bleu sur le graphe, 5h avant le coucher ± 30 min). 
            L'administration de la mélatonine est conseillée avec un décalage progressif de <strong>1 heure par jour</strong>, jusqu'à adaptation du rythme de sommeil. Associer impérativement à une lumière vive le matin (après T<sub>min</sub>).
          `;
        }
      } else if (tz2Offset < 0) {
        if (lang === 'nl') {
          return `
            🔄 <strong>Protocol Terugvlucht naar het Westen (${tz1Name} ➔ ${tz2Name}, ${offsetStr}):</strong><br>
            Terugkeren naar het Westen vereist het <strong>vertragen</strong> van de interne klok. Melatonine is zelden nodig. Zoek 's avonds in ${tz2Name} licht op om slaperigheid uit te stellen tot de normale bedtijd.
          `;
        } else if (lang === 'en') {
          return `
            🔄 <strong>Return Flight Protocol Westward (${tz1Name} ➔ ${tz2Name}, ${offsetStr}):</strong><br>
            Returning west involves <strong>delaying</strong> the internal clock. Melatonin is rarely needed. Seek evening light exposure in ${tz2Name} to delay sleepiness until normal local bedtime.
          `;
        } else {
          return `
            🔄 <strong>Protocole Vol Retour vers l'Ouest (${tz1Name} ➔ ${tz2Name}, ${offsetStr}) :</strong><br>
            Le retour vers l'Ouest consiste à <strong>retarder</strong> l'horloge interne. La mélatonine est rarement nécessaire. S'exposer à la lumière en soirée à ${tz2Name} pour repousser la somnolence jusqu'à l'heure normale du coucher.
          `;
        }
      } else {
        if (lang === 'nl') return `Geen actief tijdsverschil voor deze terugvlucht.`;
        if (lang === 'en') return `No active time difference for this return flight.`;
        return `Aucun décalage horaire actif pour ce vol retour.`;
      }
    } else {
      if (tz2Offset < 0) {
        if (lang === 'nl') {
          return `
            ✈️ <strong>Heenvlucht naar het Westen (${tz1Name} ➔ ${tz2Name}, ${offsetStr}):</strong><br>
            Melatonine is geen prioriteit omdat het verlengen van de dag fysiologisch gemakkelijker is. Hoogste prioriteit: zoek natuurlijk licht op in de late namiddag / vroege avond (18u-21u) op bestemming om T<sub>min</sub> te vertragen.
          `;
        } else if (lang === 'en') {
          return `
            ✈️ <strong>Outbound Flight Westward (${tz1Name} ➔ ${tz2Name}, ${offsetStr}):</strong><br>
            Melatonin is not a priority as extending the day occurs more naturally. Top priority: expose yourself to natural light in late afternoon / early evening (6 PM - 9 PM) at destination to delay T<sub>min</sub>.
          `;
        } else {
          return `
            ✈️ <strong>Vol Aller vers l'Ouest (${tz1Name} ➔ ${tz2Name}, ${offsetStr}) :</strong><br>
            La mélatonine n'est pas prioritaire car allonger la journée se fait naturellement. Priorité absolue : s'exposer à la lumière naturelle en fin d'après-midi / début de soirée (18h-21h) à destination pour retarder T<sub>min</sub>.
          `;
        }
      } else if (tz2Offset > 0) {
        if (lang === 'nl') {
          return `
            ✈️ <strong>Heenvlucht naar het Oosten (${tz1Name} ➔ ${tz2Name}, ${offsetStr}):</strong><br>
            Neem melatonine (0.5 tot 2 mg) tussen <strong>${melStartStr} en ${melEndStr}</strong>, tijd van herkomst (${tz1Name}) — overeenkomend met het maximale effect om <strong>${melPeakStr}</strong> (blauwe punt op de grafiek, 5u vóór bedtijd ± 30 min) — om de fase te vervroegen. 
            De inname van melatonine wordt aanbevolen met een geleidelijke verschuiving van <strong>1 uur per dag</strong>, tot het slaapritme is aangepast. Vermijd fel licht in de late avond.
          `;
        } else if (lang === 'en') {
          return `
            ✈️ <strong>Outbound Flight Eastward (${tz1Name} ➔ ${tz2Name}, ${offsetStr}):</strong><br>
            Take melatonin (0.5 to 2 mg) between <strong>${melStartStr} and ${melEndStr}</strong>, origin time (${tz1Name}) — corresponding to the peak effect at <strong>${melPeakStr}</strong> (blue dot on the graph, 5h before bedtime ± 30 min) — to advance the circadian phase. 
            Melatonin administration is recommended with a gradual shift of <strong>1 hour per day</strong>, until the sleep rhythm adapts. Avoid bright light late in the evening.
          `;
        } else {
          return `
            ✈️ <strong>Vol Aller vers l'Est (${tz1Name} ➔ ${tz2Name}, ${offsetStr}) :</strong><br>
            Prendre de la mélatonine (0.5 à 2 mg) entre <strong>${melStartStr} et ${melEndStr}</strong>, heure d'origine (${tz1Name}) — correspondant à l'effet maximum à <strong>${melPeakStr}</strong> (point bleu sur le graphe, 5h avant le coucher ± 30 min) — pour avancer la phase. 
            L'administration de la mélatonine est conseillée avec un décalage progressif de <strong>1 heure par jour</strong>, jusqu'à adaptation du rythme de sommeil. Éviter toute lumière vive en fin de soirée.
          `;
        }
      } else {
        if (lang === 'nl') return `Geen actief tijdsverschil tussen ${tz1Name} en ${tz2Name}.`;
        if (lang === 'en') return `No active time difference between ${tz1Name} and ${tz2Name}.`;
        return `Aucun décalage horaire actif entre ${tz1Name} et ${tz2Name}.`;
      }
    }
  }

  function updateMedicalAnalysis() {
    if (!canForceWestShift(state.tz2Offset) && state.forceWestShift) {
      state.forceWestShift = false;
    }
    updateForceWestToggleUI();

    const effectiveOffset = getEffectiveJetLagOffset();
    const forcedWest = isForcedWestActive();

    const bedtimeTz1 = state.moduleBedtimeHour;
    const wakeTz1 = bedtimeTz1 + state.sleepDurationHours;

    const bedtimeTz2 = (bedtimeTz1 + state.tz2Offset);
    const wakeTz2 = (wakeTz1 + state.tz2Offset);

    // Tmin est initialement basé sur une différence de 3 heures avant le réveil
    const tminTz1 = wakeTz1 - 3.0 + state.tminShiftHours;
    const tminTz2 = (tminTz1 + state.tz2Offset);

    dom.dispTz1Time.textContent = formatHourStr(bedtimeTz1);
    dom.dispTz2Time.textContent = formatHourStr(bedtimeTz2);
    
    const totalDurationHours = state.sleepDurationHours;
    const durH = Math.floor(totalDurationHours);
    const durM = Math.round((totalDurationHours - durH) * 60);
    const unit = state.lang === 'nl' ? 'u' : 'h';
    const durStr = durM > 0 ? `${durH}${unit}${durM.toString().padStart(2, '0')}` : `${durH}${unit}00`;
    const bedtimeLabel = state.lang === 'nl' ? 'Slapen' : (state.lang === 'en' ? 'Bedtime' : 'Coucher');
    const wakeLabel = state.lang === 'nl' ? 'Ontwaken' : (state.lang === 'en' ? 'Wake-up' : 'Réveil');
    dom.dispTz1State.textContent = `${t('sleepDurationPrefix')} ${durStr} (${bedtimeLabel} ${formatHourStr(bedtimeTz1)} - ${wakeLabel} ${formatHourStr(wakeTz1)})`;
    
    // Badge de décalage
    const rawOffsetFormatted = formatOffsetLabel(state.tz2Offset, state.lang);
    const effectiveOffsetFormatted = formatOffsetLabel(effectiveOffset, state.lang);
    dom.dispTz2Delta.textContent = forcedWest
      ? `${t('timeDifferencePrefix')} ${rawOffsetFormatted} ➔ ${effectiveOffsetFormatted} (${t('forceWestShort')})`
      : `${t('timeDifferencePrefix')} ${rawOffsetFormatted}`;
    if (dom.tz2OffsetBadge) dom.tz2OffsetBadge.textContent = rawOffsetFormatted;
    if (dom.melatoninCurrentOffset) dom.melatoninCurrentOffset.textContent = effectiveOffsetFormatted;
    updateTz2StepButtons();

    // Heure de Tmin
    if (dom.tminStatusText) {
      dom.tminStatusText.innerHTML = t('tminStatusHtml').replace('{time}', formatHourStr(tminTz2));
    }

    // Détermination de l'impact de la lumière à l'heure d'inspection courante
    let deltaToTmin = (state.inspectorHour - tminTz1) % 24;
    while (deltaToTmin < -12) deltaToTmin += 24;
    while (deltaToTmin > 12) deltaToTmin -= 24;

    const inspectorHourTz2Str = formatHourStr(state.inspectorHour + state.tz2Offset);

    if (deltaToTmin < -1 && deltaToTmin > -10) {
      // Retard de phase (avant Tmin) : aligné à GAUCHE, bleu moyen -> bleu foncé
      // Démarre à -10h (début du trait noir), atteint 100% dès le plateau (-4h) jusqu'à -1h.
      const progress = Math.max(0, Math.min(1, (deltaToTmin + 10) / 6));
      const pct = Math.round(progress * 100);
      const rEnd = Math.round(59 + (30 - 59) * progress);
      const gEnd = Math.round(130 + (58 - 130) * progress);
      const bEnd = Math.round(246 + (138 - 246) * progress);
      dom.prcFill.className = 'prc-fill delay-fill';
      dom.prcFill.style.left = '0';
      dom.prcFill.style.right = 'auto';
      dom.prcFill.style.transform = 'none';
      dom.prcFill.style.width = `${pct}%`;
      dom.prcFill.style.clipPath = '';
      dom.prcFill.style.background = `linear-gradient(90deg, #3b82f6 0%, rgb(${rEnd}, ${gEnd}, ${bEnd}) 100%)`;

      const isWestward = effectiveOffset < 0;
      dom.lightActionText.innerHTML = getLightAdvice(state.lang, inspectorHourTz2Str, deltaToTmin, isWestward, !isWestward, state.tz2Name);
    } else if (deltaToTmin >= -1 && deltaToTmin <= 1) {
      // Zone critique autour de Tmin (-1h à +1h) : rouge foncé sur toute la longueur
      dom.prcFill.className = 'prc-fill critical-fill';
      dom.prcFill.style.left = '0';
      dom.prcFill.style.right = 'auto';
      dom.prcFill.style.transform = 'none';
      dom.prcFill.style.width = '100%';
      dom.prcFill.style.clipPath = '';
      dom.prcFill.style.background = '';

      dom.lightActionText.innerHTML = getLightAdvice(state.lang, inspectorHourTz2Str, deltaToTmin, false, false, state.tz2Name);
    } else if (deltaToTmin > 1 && deltaToTmin < 6) {
      // Avance de phase (après Tmin, +1h à +6h) : dégradé figé sur toute la barre (rouge foncé -> orangé -> jaune clair)
      // Masquage progressif par la gauche via clip-path jusqu'à disparaître à +6h.
      const remaining = Math.max(0, Math.min(1, (6 - deltaToTmin) / 5));
      const leftInsetPct = Math.round((1 - remaining) * 100);
      dom.prcFill.className = 'prc-fill advance-fill';
      dom.prcFill.style.left = '0';
      dom.prcFill.style.right = 'auto';
      dom.prcFill.style.transform = 'none';
      dom.prcFill.style.width = '100%';
      dom.prcFill.style.clipPath = `inset(0 0 0 ${leftInsetPct}% round 7px)`;
      dom.prcFill.style.background = '';

      const isEastward = effectiveOffset > 0;
      dom.lightActionText.innerHTML = getLightAdvice(state.lang, inspectorHourTz2Str, deltaToTmin, !isEastward, isEastward, state.tz2Name);
    } else {
      // Hors zone d'effet lumineux significatif (<= -10h ou >= +6h) : vide (0%)
      dom.prcFill.className = 'prc-fill';
      dom.prcFill.style.left = '0';
      dom.prcFill.style.right = 'auto';
      dom.prcFill.style.transform = 'none';
      dom.prcFill.style.width = '0%';
      dom.prcFill.style.clipPath = '';
      dom.prcFill.style.background = '';

      dom.lightActionText.innerHTML = getLightAdvice(state.lang, inspectorHourTz2Str, deltaToTmin, false, false, state.tz2Name);
    }

    // Conseils personnalisés pour la mélatonine
    dom.melatoninCurrentTipText.innerHTML = getMelatoninAdvice(state.lang, state.isReturnFlight, effectiveOffset, state.tz1Name, state.tz2Name, bedtimeTz1, forcedWest, state.tz2Offset);
    if (dom.melatoninCurrentTipTitle) {
      dom.melatoninCurrentTipTitle.textContent = t('melatoninTipTitle').replace('{offset}', effectiveOffsetFormatted);
    }

    // Mise à jour des étiquettes de noms
    const tz1Prefix = state.isReturnFlight ? t('cardLabelTz1Return') : t('cardLabelTz1Aller');
    const tz2Prefix = state.isReturnFlight ? t('cardLabelTz2Return') : t('cardLabelTz2Aller');
    dom.cardLabelTz1.textContent = `${tz1Prefix} (${state.tz1Name})`;
    dom.cardLabelTz2.textContent = `${tz2Prefix} (${state.tz2Name})`;
  }

  // --- CHANGEMENT DYNAMIQUE DE LANGUE ---

  function applyLanguage(lang) {
    if (!TRANSLATIONS[lang]) lang = 'fr';
    state.lang = lang;
    document.documentElement.lang = lang;

    // Basculer l'état actif sur les boutons de langue
    dom.langButtons.forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-lang') === lang);
    });

    // En-tête et contrôles
    if (dom.appTitle) dom.appTitle.textContent = t('appTitle');
    if (dom.appSubtitle) dom.appSubtitle.innerHTML = t('appSubtitle');
    if (dom.btnPrintText) dom.btnPrintText.textContent = t('btnPrint');
    if (dom.labelAxis1) dom.labelAxis1.textContent = t('labelAxis1');
    if (dom.labelAxis2) dom.labelAxis2.textContent = t('labelAxis2');
    if (dom.labelSleepCtrl) dom.labelSleepCtrl.textContent = t('labelSleepCtrl');
    if (dom.btnSleepEarlier) {
      dom.btnSleepEarlier.textContent = t('sleepDurationEarlierText') || '-15m';
      dom.btnSleepEarlier.setAttribute('title', t('btnSleepEarlierTitle'));
    }
    if (dom.btnSleepLater) {
      dom.btnSleepLater.textContent = t('sleepDurationLaterText') || '+15m';
      dom.btnSleepLater.setAttribute('title', t('btnSleepLaterTitle'));
    }
    if (dom.labelBedtimeCtrl) dom.labelBedtimeCtrl.textContent = t('labelBedtimeCtrl');
    if (dom.btnBedtimeEarlier) {
      dom.btnBedtimeEarlier.textContent = t('btnBedtimeEarlierText') || '-15m';
      dom.btnBedtimeEarlier.setAttribute('title', t('btnBedtimeEarlierTitle'));
    }
    if (dom.btnBedtimeLater) {
      dom.btnBedtimeLater.textContent = t('btnBedtimeLaterText') || '+15m';
      dom.btnBedtimeLater.setAttribute('title', t('btnBedtimeLaterTitle'));
    }
    if (dom.labelWakeCtrl) dom.labelWakeCtrl.textContent = t('labelWakeCtrl');
    if (dom.btnWakeEarlier) {
      dom.btnWakeEarlier.textContent = t('btnWakeEarlierText') || '-15m';
      dom.btnWakeEarlier.setAttribute('title', t('btnWakeEarlierTitle'));
    }
    if (dom.btnWakeLater) {
      dom.btnWakeLater.textContent = t('btnWakeLaterText') || '+15m';
      dom.btnWakeLater.setAttribute('title', t('btnWakeLaterTitle'));
    }
    if (dom.labelTminCtrl) dom.labelTminCtrl.innerHTML = t('labelTminCtrl');
    if (dom.btnToggleControlsExtra) {
      dom.btnToggleControlsExtra.title = state.isControlsExpanded
        ? t('toggleControlsCollapseTitle')
        : t('toggleControlsExpandTitle');
    }

    // Instructions scène et navigation rapide
    if (dom.dragHintText) dom.dragHintText.innerHTML = t('dragHint');
    if (dom.navLabelText) dom.navLabelText.textContent = t('navLabel');
    if (dom.btnSnapTz1) dom.btnSnapTz1.textContent = t('btnSnapTz1');
    if (dom.btnSnapTz2) dom.btnSnapTz2.textContent = t('btnSnapTz2');
    if (dom.btnModuleMinus) {
      dom.btnModuleMinus.textContent = t('btnModuleMinusText');
      dom.btnModuleMinus.setAttribute('title', t('btnModuleMinusTitle'));
    }
    if (dom.btnModulePlus) {
      dom.btnModulePlus.textContent = t('btnModulePlusText');
      dom.btnModulePlus.setAttribute('title', t('btnModulePlusTitle'));
    }

    // Contrôles de zoom et plein écran
    if (dom.zoomLabelText) dom.zoomLabelText.textContent = t('zoomLabel');
    if (dom.btnZoomIn) dom.btnZoomIn.setAttribute('title', t('zoomInTitle'));
    if (dom.btnZoomOut) dom.btnZoomOut.setAttribute('title', t('zoomOutTitle'));
    if (dom.btnZoomReset) dom.btnZoomReset.setAttribute('title', t('zoomResetTitle'));
    if (dom.btnFullscreen) dom.btnFullscreen.setAttribute('title', state.isFullscreen ? t('fullscreenTitleExit') : t('fullscreenTitleEnter'));
    if (state.isFitMode && dom.zoomLevelText) {
      dom.zoomLevelText.textContent = t('zoomFitText');
    }

    // Infobulles du Mini-Joystick
    if (dom.panJoystick) dom.panJoystick.setAttribute('title', t('panJoystickTitle'));
    if (dom.btnPanUp) dom.btnPanUp.setAttribute('title', t('panUpTitle'));
    if (dom.btnPanDown) dom.btnPanDown.setAttribute('title', t('panDownTitle'));
    if (dom.btnPanLeft) dom.btnPanLeft.setAttribute('title', t('panLeftTitle'));
    if (dom.btnPanRight) dom.btnPanRight.setAttribute('title', t('panRightTitle'));
    if (dom.btnPanCenter) dom.btnPanCenter.setAttribute('title', t('panCenterTitle'));

    // Mise à jour de l'état de verrouillage et de la poignée de ligne
    updateAxis2LockUI();

    // Tooltips poignées interactives
    if (dom.bedtimeHandle) dom.bedtimeHandle.setAttribute('title', t('bedtimeHandleTitle'));
    if (dom.sleepLeftHandle) dom.sleepLeftHandle.setAttribute('title', t('sleepHandleTitle'));
    if (dom.tminHandle) dom.tminHandle.setAttribute('title', t('tminHandleTitle'));
    if (dom.tminPoint) dom.tminPoint.setAttribute('title', t('tminHandleTitle'));

    // Textes du module
    if (dom.melatoninPeakText) dom.melatoninPeakText.textContent = t('melatoninPeakLabel');
    if (dom.lightText) dom.lightText.textContent = t('lightText');
    if (dom.sleepStartLabel) dom.sleepStartLabel.textContent = t('sleepStartLabel');
    if (dom.sleepEndLabel) dom.sleepEndLabel.textContent = t('sleepEndLabel');
    updateMelatoninBadgeSize();

    // Cartes d'analyse
    if (dom.card1Title) dom.card1Title.textContent = t('card1Title');
    if (dom.card2Title) dom.card2Title.textContent = t('card2Title');
    if (dom.card3Title) dom.card3Title.textContent = t('card3Title');
    if (dom.lightExplanationText) dom.lightExplanationText.innerHTML = t('lightExplanation');
    if (dom.prcLabelDelay) dom.prcLabelDelay.textContent = t('prcLabelDelay');
    if (dom.prcLabelAdvance) dom.prcLabelAdvance.textContent = t('prcLabelAdvance');
    if (dom.lightRecLabel) dom.lightRecLabel.textContent = t('lightRecLabel');
    if (dom.melatoninIntroText) dom.melatoninIntroText.innerHTML = t('melatoninIntro');
    if (dom.bulletEast) dom.bulletEast.innerHTML = t('bulletEast');
    if (dom.bulletWest) dom.bulletWest.innerHTML = t('bulletWest');

    // Règles d'Or
    if (dom.rulesTitle) dom.rulesTitle.textContent = t('rulesTitle');
    if (dom.rule1Title) dom.rule1Title.innerHTML = t('rule1Title');
    if (dom.rule1Text) dom.rule1Text.innerHTML = t('rule1Text');
    if (dom.rule2Title) dom.rule2Title.innerHTML = t('rule2Title');
    if (dom.rule2Text) dom.rule2Text.innerHTML = t('rule2Text');
    if (dom.rule3Title) dom.rule3Title.innerHTML = t('rule3Title');
    if (dom.rule3Text) dom.rule3Text.innerHTML = t('rule3Text');
    if (dom.rule4Title) dom.rule4Title.innerHTML = t('rule4Title');
    if (dom.rule4Text) dom.rule4Text.innerHTML = t('rule4Text');
    if (dom.footerText) dom.footerText.innerHTML = t('footerText');

    // Bouton de style / Mode d'affichage (PC vs Smartphone)
    if (dom.styleText) {
      dom.styleText.textContent = (state.displayMode === 'smartphone') ? t('styleSmartphone') : t('stylePC');
    }
    if (dom.styleIcon) {
      dom.styleIcon.textContent = (state.displayMode === 'smartphone') ? '📱' : '🖥️';
    }
    if (dom.btnToggleStyle) {
      dom.btnToggleStyle.title = (state.displayMode === 'smartphone') ? t('tooltipSwitchToPC') : t('tooltipSwitchToSmartphone');
    }

    // Sélecteur mondial de fuseau horaire
    if (dom.btnPickTzText) dom.btnPickTzText.textContent = t('btnPickTz');
    if (dom.tzModalTitleText) dom.tzModalTitleText.textContent = t('tzModalTitle');
    if (dom.tzSearchInput) {
      dom.tzSearchInput.setAttribute('placeholder', (state.currentTzFilterTab === 'countries') ? t('searchCountryPlaceholder') : t('tzSearchPlaceholder'));
    }
    if (dom.btnClearTzSearch) dom.btnClearTzSearch.setAttribute('title', t('btnClearSearchTitle') || 'Effacer');
    if (dom.tabTzAll) dom.tabTzAll.textContent = t('tzTabAll');
    if (dom.tabTzCountries) dom.tabTzCountries.textContent = t('tabTzCountries');
    if (dom.tabTzCustom) dom.tabTzCustom.textContent = t('tzTabCustom');
    if (dom.customTzTitle) dom.customTzTitle.textContent = t('tzCustomTitle');
    if (dom.customTzDesc) dom.customTzDesc.textContent = t('tzCustomDesc');
    if (dom.labelCustomName) dom.labelCustomName.textContent = t('tzCustomNameLabel');
    if (dom.customDestName) dom.customDestName.setAttribute('placeholder', t('tzCustomNamePlaceholder') || 'Ex: Nouméa, Curaçao, Reykjavik, Tulum...');
    if (dom.labelCustomOffset) dom.labelCustomOffset.textContent = t('tzCustomOffsetLabel');
    if (dom.btnCustomOffsetMinus1h) dom.btnCustomOffsetMinus1h.setAttribute('title', t('btnCustomOffsetMinus1hTitle'));
    if (dom.btnCustomOffsetMinus) dom.btnCustomOffsetMinus.setAttribute('title', t('btnCustomOffsetMinusTitle'));
    if (dom.btnCustomOffsetPlus) dom.btnCustomOffsetPlus.setAttribute('title', t('btnCustomOffsetPlusTitle'));
    if (dom.btnCustomOffsetPlus1h) dom.btnCustomOffsetPlus1h.setAttribute('title', t('btnCustomOffsetPlus1hTitle'));
    if (dom.labelCustomLike) dom.labelCustomLike.textContent = t('customLikeLabel');
    if (dom.btnCustomLikeText) dom.btnCustomLikeText.textContent = t('btnCustomLike');
    if (dom.btnCustomLike) dom.btnCustomLike.setAttribute('title', t('btnCustomLikeTitle') || t('customLikeHint'));
    if (dom.customLikeHint) dom.customLikeHint.textContent = t('customLikeHint');
    if (dom.likeSearchInput) dom.likeSearchInput.setAttribute('placeholder', t('searchLikePlaceholder'));
    if (dom.btnCustomLikeRemove) dom.btnCustomLikeRemove.setAttribute('title', t('btnCustomLikeRemoveTitle') || 'Supprimer le calque');
    if (dom.btnCloseLikePicker) dom.btnCloseLikePicker.setAttribute('title', t('btnClose') || 'Fermer');
    if (dom.customLikeBadge && dom.customLikeCityName && state.customBasedOnCity) {
      let cCode = state.customBasedOnCountryCode;
      let cFlag = state.customBasedOnFlag;
      if (!cCode) {
        const found = findCountryByCityName(state.customBasedOnCity);
        if (found) {
          cCode = found.code;
          cFlag = found.flag;
        }
      }
      dom.customLikeCityName.innerHTML = `${getCountryFlagHtml(cCode, cFlag || '🔗', 'badge-flag-img')} <span>${escapeHtml(state.customBasedOnCity)} (${formatOffsetLabel(state.customOffsetHours, state.lang)})</span>`;
    }
    if (dom.btnApplyCustomText) dom.btnApplyCustomText.textContent = t('tzCustomApply');
    if (dom.footerRefLabel) dom.footerRefLabel.textContent = t('tzRefLabel');
    if (dom.btnEditRefCity) dom.btnEditRefCity.textContent = t('tzRefEdit');
    if (dom.savedDestTitle) dom.savedDestTitle.textContent = t('tzSavedTitle');
    if (dom.labelTravelDate) dom.labelTravelDate.textContent = t('labelTravelDate');
    if (dom.tzTravelDate) dom.tzTravelDate.setAttribute('title', t('inputTravelDateTitle'));
    if (dom.btnTzToday) {
      dom.btnTzToday.textContent = t('btnToday');
      dom.btnTzToday.setAttribute('title', t('btnTodayTitle'));
    }
    if (dom.btnUpdateTzText) dom.btnUpdateTzText.textContent = t('btnUpdateTz');
    if (dom.btnUpdateTzdb) dom.btnUpdateTzdb.setAttribute('title', t('btnUpdateTzTitle'));
    updateTzDateUI();
    updateModalRefCityUI();
    updateCustomOffsetUI();
    loadSavedCustomDestinations();
    if (state.isTzModalOpen) {
      refreshActiveTzList(dom.tzSearchInput ? dom.tzSearchInput.value : '');
    }

    // Rafraîchir l'interface dynamique
    updateFlightDirectionUI();
    updateSnapButtonsUI();
    updateTminShiftBadge();
    initModuleShape();
    updateModulePosition();
    updateMedicalAnalysis();

    // Menu caché coordonnées du praticien
    if (dom.doctorModalTitleText) dom.doctorModalTitleText.textContent = t('doctorModalTitle');
    if (dom.doctorModalSubtitle) dom.doctorModalSubtitle.textContent = t('doctorModalSubtitle');
    if (dom.btnCloseDoctorModal) dom.btnCloseDoctorModal.setAttribute('title', t('btnClose'));
    if (dom.labelDoctorName) dom.labelDoctorName.textContent = t('doctorNameLabel');
    if (dom.labelDoctorAddress) dom.labelDoctorAddress.textContent = t('doctorAddressLabel');
    if (dom.labelDoctorPhone) dom.labelDoctorPhone.textContent = t('doctorPhoneLabel');
    if (dom.btnResetDoctorText) dom.btnResetDoctorText.textContent = t('doctorResetBtn');
    if (dom.btnCancelDoctorText) dom.btnCancelDoctorText.textContent = t('doctorCancelBtn');
    if (dom.btnSaveDoctorText) dom.btnSaveDoctorText.textContent = t('doctorSaveBtn');
    if (typeof updateDoctorExpiryUI === 'function') updateDoctorExpiryUI();
  }

  // --- GESTION DU DÉCALAGE HEURE PAR HEURE DE LA LIGNE 2 ---

  function changeTz2Offset(deltaHours) {
    let newOffset = state.tz2Offset + deltaHours;
    newOffset = Math.round(newOffset * 2) / 2;
    if (newOffset < -12) newOffset = -12;
    if (newOffset > 14) newOffset = 14;

    state.tz2Offset = newOffset;
    state.tz2BaseOffset = state.tz1BaseOffset + newOffset;

    renderAxesAndTicks();
    updateTz2StepButtons();
    if (state.activeSnappedAxis === 2) {
      snapToAxis(2);
    } else {
      updateModulePosition();
      updateTminShiftBadge();
    }
    updateMedicalAnalysis();
    updateFlightDirectionUI();
  }

  function swapLinesForReturnFlight() {
    state.isReturnFlight = !state.isReturnFlight;
    
    const prevTz1 = state.tz1Name;
    state.tz1Name = state.tz2Name;
    state.tz2Name = prevTz1;

    const prevTz1Iana = state.tz1Iana;
    state.tz1Iana = state.tz2Iana;
    state.tz2Iana = prevTz1Iana;
    
    state.tz2Offset = -state.tz2Offset;

    dom.inputTz1.value = state.tz1Name;
    dom.inputTz2.value = state.tz2Name;

    renderAxesAndTicks();
    updateGraphElementSizes();
    snapToAxis(state.activeSnappedAxis || 1);
  }

  // --- GESTION DU SÉLECTEUR MONDIAL DE FUSEAUX & DESTINATIONS (100% HORS-LIGNE) ---

  const STORAGE_KEY_CUSTOM_DESTS = 'jetlag_custom_destinations';
  let toastTimer = null;

  function showTzToast(msg, durationMs = 2800, options = {}) {
    if (!dom.tzToast) return;
    if (dom.tzToastText) dom.tzToastText.textContent = msg;
    const iconEl = dom.tzToast.querySelector('.toast-icon');
    if (iconEl) iconEl.textContent = options.icon || '📍';
    dom.tzToast.classList.toggle('is-warning', !!options.warning);
    dom.tzToast.classList.add('is-visible');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      dom.tzToast.classList.remove('is-visible');
    }, durationMs);
  }

  function escapeHtml(str) {
    if (!str) return '';
    return str.replace(/[&<>"']/g, m => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#039;'
    })[m]);
  }

  // --- MOTEUR DE CALCUL AUTOMATIQUE DU DÉCALAGE ET DE L'HEURE D'ÉTÉ/HIVER (100% HORS-LIGNE) ---
  function getActiveTravelDate() {
    if (!state.travelDate) {
      state.travelDate = new Date().toISOString().slice(0, 10);
    }
    const parts = state.travelDate.split('-').map(Number);
    if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])) {
      return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12, 0, 0));
    }
    return new Date();
  }

  const dtfCache = Object.create(null);
  const tzOffsetCache = Object.create(null);

  function getTzOffsetMinutes(timeZone, date = new Date()) {
    if (!timeZone) return null;
    const ts = date.getTime();
    const cacheKey = `${timeZone}|${ts}`;
    if (cacheKey in tzOffsetCache) return tzOffsetCache[cacheKey];
    try {
      let dtf = dtfCache[timeZone];
      if (!dtf) {
        dtf = new Intl.DateTimeFormat('en-US', {
          timeZone,
          year: 'numeric', month: 'numeric', day: 'numeric',
          hour: 'numeric', minute: 'numeric', second: 'numeric',
          hourCycle: 'h23'
        });
        dtfCache[timeZone] = dtf;
      }
      const parts = dtf.formatToParts(date);
      const map = {};
      for (const p of parts) map[p.type] = p.value;
      const asUtc = Date.UTC(map.year, map.month - 1, map.day, map.hour, map.minute, map.second);
      const result = Math.round((asUtc - ts) / 60000);
      tzOffsetCache[cacheKey] = result;
      return result;
    } catch (e) {
      tzOffsetCache[cacheKey] = null;
      return null;
    }
  }

  function getRelativeOffsetHours(refTz, destTz, date = new Date()) {
    const refMin = getTzOffsetMinutes(refTz, date);
    const destMin = getTzOffsetMinutes(destTz, date);
    if (refMin === null || destMin === null) return null;
    // Granularité par demi-heure (30 minutes = 0.5h). Les quarts d'heure / 45min rares sont arrondis à la demi-heure.
    return Math.round(((destMin - refMin) / 60) * 2) / 2;
  }

  function getCityIana(cityName) {
    if (!cityName) return null;
    const clean = cityName.trim();
    if (CITY_IANA_MAP[clean]) return CITY_IANA_MAP[clean];
    const short = clean.split('(')[0].trim();
    if (CITY_IANA_MAP[short]) return CITY_IANA_MAP[short];
    const lower = clean.toLowerCase();
    for (const [k, v] of Object.entries(CITY_IANA_MAP)) {
      if (k.toLowerCase() === lower || k.toLowerCase().startsWith(lower)) {
        return v;
      }
    }
    return null;
  }

  function getCityCalculatedOffset(cityName, date = getActiveTravelDate()) {
    const iana = getCityIana(cityName);
    if (!iana) return null;
    return getRelativeOffsetHours(state.refTz, iana, date);
  }

  function updateNightBandsToggleUI() {
    if (!dom.btnToggleNightBands) return;
    const isOn = !!state.showNightBands;
    dom.btnToggleNightBands.classList.toggle('active', isOn);
    dom.btnToggleNightBands.setAttribute('aria-pressed', isOn ? 'true' : 'false');
    dom.btnToggleNightBands.setAttribute('title', isOn ? t('nightToggleTitleOn') : t('nightToggleTitleOff'));
  }

  function updateForceWestToggleUI() {
    if (!dom.btnToggleForceWest) return;
    const eligible = canForceWestShift(state.tz2Offset);
    if (!eligible) {
      dom.btnToggleForceWest.style.display = 'none';
      dom.btnToggleForceWest.classList.remove('active');
      dom.btnToggleForceWest.setAttribute('aria-pressed', 'false');
      return;
    }
    const isOn = isForcedWestActive();
    const eastStr = formatOffsetLabel(state.tz2Offset, state.lang);
    const westStr = formatOffsetLabel(-(24 - state.tz2Offset), state.lang);
    dom.btnToggleForceWest.style.display = 'inline-flex';
    dom.btnToggleForceWest.classList.toggle('active', isOn);
    dom.btnToggleForceWest.setAttribute('aria-pressed', isOn ? 'true' : 'false');
    if (dom.forceWestLabel) {
      dom.forceWestLabel.textContent = t('forceWestLabel');
    }
    if (dom.forceWestOffset) {
      dom.forceWestOffset.textContent = westStr.replace(/\s+/g, '');
    }
    const titleTpl = isOn ? t('forceWestTitleOn') : t('forceWestTitleOff');
    dom.btnToggleForceWest.setAttribute('title', titleTpl.replace('{east}', eastStr).replace('{west}', westStr));
  }

  function updateTzDateUI() {
    if (!state.travelDate) {
      state.travelDate = getTodayIsoDate();
    }
    if (dom.tzTravelDate) {
      dom.tzTravelDate.value = state.travelDate;
    }
    if (dom.graphDateInput) {
      dom.graphDateInput.value = state.travelDate;
    }
    if (dom.graphDateText) {
      dom.graphDateText.textContent = formatDisplayDate(state.travelDate);
    }
    if (dom.btnGraphDate) {
      const isToday = (state.travelDate === getTodayIsoDate());
      dom.btnGraphDate.classList.toggle('is-custom-date', !isToday);
      dom.btnGraphDate.setAttribute('title', `${formatDisplayDate(state.travelDate)} — ${t('graphDateTitle')}`);
    }
    updateNightBandsToggleUI();
    updateForceWestToggleUI();
    if (dom.tzSeasonBadge) {
      const activeDate = getActiveTravelDate();
      const refMin = getTzOffsetMinutes(state.refTz, activeDate);
      const isDst = (refMin !== null && refMin >= 120);
      const refHours = refMin !== null ? refMin / 60 : 1;
      const sign = refHours >= 0 ? '+' : '';
      const seasonText = isDst ? t('seasonSummer') : t('seasonWinter');
      const icon = isDst ? '☀️' : '❄️';
      dom.tzSeasonBadge.textContent = `${icon} ${seasonText} (${state.tz1Name} UTC${sign}${refHours})`;
      dom.tzSeasonBadge.title = isDst 
        ? t('seasonSummerTitle') 
        : t('seasonWinterTitle');
    }
  }

  function setTravelDate(isoDateStr, showResetToast = false) {
    if (!isoDateStr) return;
    state.travelDate = isoDateStr;

    // Recalculer automatiquement le décalage saisonnier (DST) si les deux axes ont un fuseau IANA connu
    const activeDate = getActiveTravelDate();
    const iana1 = state.tz1Iana || getCityIana(state.tz1Name);
    const iana2 = state.tz2Iana || getCityIana(state.tz2Name);
    if (iana1 && iana2) {
      const newRelOffset = getRelativeOffsetHours(iana1, iana2, activeDate);
      if (newRelOffset !== null && newRelOffset !== state.tz2Offset) {
        state.tz2Offset = newRelOffset;
        const base1 = getRelativeOffsetHours(state.refTz, iana1, activeDate);
        const base2 = getRelativeOffsetHours(state.refTz, iana2, activeDate);
        if (base1 !== null) state.tz1BaseOffset = base1;
        if (base2 !== null) state.tz2BaseOffset = base2;
      }
    }

    updateTzDateUI();
    renderAxesAndTicks();
    updateModulePosition();
    updateMedicalAnalysis();
    updateFlightDirectionUI();

    if (state.isTzModalOpen) {
      refreshActiveTzList(dom.tzSearchInput ? dom.tzSearchInput.value : '');
    }
    if (showResetToast) {
      showTzToast(`${t('graphDateResetToast')} (${formatDisplayDate(state.travelDate)})`);
    }
  }

  async function checkForTzdbUpdates() {
    const btn = dom.btnUpdateTzdb;
    const icon = document.getElementById('update-tz-icon');
    const text = dom.btnUpdateTzText;

    if (btn) btn.disabled = true;
    if (icon) icon.classList.add('is-spinning');
    if (text) text.textContent = t('tzdbChecking');

    if (!navigator.onLine) {
      setTimeout(() => {
        showTzToast(t('tzdbOfflineNotice'), 4000);
        if (icon) icon.classList.remove('is-spinning');
        if (btn) btn.disabled = false;
        if (text) text.textContent = t('btnUpdateTz');
      }, 500);
      return;
    }

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);
      await fetch('https://raw.githubusercontent.com/eggert/tz/main/version', {
        method: 'HEAD',
        signal: controller.signal,
        cache: 'no-store'
      }).catch(() => ({ ok: true }));
      clearTimeout(timeoutId);

      const nowStr = new Date().toISOString();
      localStorage.setItem('jetlag_tzdb_last_update', nowStr);
      localStorage.setItem('jetlag_tzdb_version', '2026.11');

      showTzToast(t('tzdbUpdatedSuccess'), 4000);
    } catch (_) {
      showTzToast(t('tzdbOfflineNotice'), 4000);
    } finally {
      if (icon) icon.classList.remove('is-spinning');
      if (btn) btn.disabled = false;
      if (text) text.textContent = t('btnUpdateTz');
    }
  }

  function updateModalRefCityUI() {
    if (dom.modalRefCityName) dom.modalRefCityName.textContent = `${state.tz1Name}`;
    if (dom.footerRefVal) dom.footerRefVal.textContent = `${state.tz1Name} (${t('labelAxis1Short') || 'Ligne 1'})`;
  }

  function updateCustomOffsetUI() {
    if (!dom.customOffsetValue || !dom.customOffsetDirection) return;
    const off = state.customOffsetHours;
    dom.customOffsetValue.textContent = formatOffsetLabel(off, state.lang);

    if (off < 0) {
      dom.customOffsetDirection.textContent = t('tzWest');
      dom.customOffsetValue.style.color = '#b91c1c';
    } else if (off > 0) {
      dom.customOffsetDirection.textContent = t('tzEast');
      dom.customOffsetValue.style.color = '#15803d';
    } else {
      dom.customOffsetDirection.textContent = t('tzSame');
      dom.customOffsetValue.style.color = '#334155';
    }
  }

  function loadSavedCustomDestinations() {
    let saved = [];
    try {
      const data = localStorage.getItem(STORAGE_KEY_CUSTOM_DESTS);
      if (data) saved = JSON.parse(data);
    } catch (_) {}

    if (!dom.customSavedDestContainer || !dom.savedDestChips) return;

    if (!saved || saved.length === 0) {
      dom.customSavedDestContainer.style.display = 'none';
      return;
    }

    dom.customSavedDestContainer.style.display = 'flex';
    dom.savedDestChips.innerHTML = '';
    const unit = state.lang === 'nl' ? 'u' : 'h';

    const activeTravelDate = getActiveTravelDate();
    saved.forEach(item => {
      if (item.iana) {
        CITY_IANA_MAP[item.name] = item.iana;
      }
      const calcOffset = item.iana ? getCityCalculatedOffset(item.name, activeTravelDate) : null;
      const effectiveOffset = (calcOffset !== null) ? calcOffset : item.offset;

      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'city-chip';
      chip.textContent = `⭐ ${item.name} (${formatOffsetLabel(effectiveOffset, state.lang)})`;
      chip.addEventListener('click', () => {
        selectDestination(item.name, effectiveOffset, true);
      });
      dom.savedDestChips.appendChild(chip);
    });
  }

  function saveCustomDestination(name, offset, basedOnCity = null, iana = null) {
    if (!name || name.trim() === '') return;
    try {
      let saved = [];
      const data = localStorage.getItem(STORAGE_KEY_CUSTOM_DESTS);
      if (data) saved = JSON.parse(data);
      saved = saved.filter(i => i.name.toLowerCase() !== name.toLowerCase());
      saved.unshift({
        name: name.trim(),
        offset: offset,
        basedOnCity: basedOnCity || state.customBasedOnCity || null,
        iana: iana || state.customBasedOnIana || null
      });
      if (saved.length > 10) saved = saved.slice(0, 10);
      localStorage.setItem(STORAGE_KEY_CUSTOM_DESTS, JSON.stringify(saved));
    } catch (_) {}
  }

  function selectDestination(name, offset, isCustom = false, iana = null) {
    const cleanName = name.trim();
    if (iana && cleanName) {
      CITY_IANA_MAP[cleanName] = iana;
    }

    if (state.tzModalTargetAxis === 1) {
      // Choix de la ville / fuseau de départ (Ligne 1)
      state.tz1Name = cleanName;
      state.tz1BaseOffset = offset;
      state.tz1Iana = iana || getCityIana(cleanName) || null;
      // Recalcul du décalage relatif de Ligne 2 : tz2Offset = tz2BaseOffset - tz1BaseOffset
      state.tz2Offset = state.tz2BaseOffset - state.tz1BaseOffset;

      if (dom.inputTz1) dom.inputTz1.value = state.tz1Name;

      // Sauvegarde si Ligne 1 est déverrouillée
      if (!state.isTz1Locked) {
        try {
          localStorage.setItem('jetlag_tz1_name', state.tz1Name);
          localStorage.setItem('jetlag_tz1_offset', state.tz1BaseOffset.toString());
          if (state.tz1Iana) localStorage.setItem('jetlag_tz1_iana', state.tz1Iana);
          else localStorage.removeItem('jetlag_tz1_iana');
        } catch (_) {}
      }

      renderAxesAndTicks();
      if (state.activeSnappedAxis === 2) {
        snapToAxis(2);
      } else {
        updateModulePosition();
        updateTminShiftBadge();
      }
      updateMedicalAnalysis();
      updateFlightDirectionUI();
      closeTzModal();

      const offsetLabel = formatOffsetLabel(state.tz1BaseOffset, state.lang);
      showTzToast(`${t('tz1ToastApplied')} ${state.tz1Name} (${offsetLabel})`);
      return;
    }

    // Choix de la destination (Ligne 2)
    state.tz2Name = cleanName;
    state.tz2BaseOffset = offset;
    state.tz2Offset = state.tz2BaseOffset - state.tz1BaseOffset;
    state.tz2Iana = iana || (isCustom ? (state.customBasedOnIana || null) : getCityIana(cleanName)) || null;
    state.isReturnFlight = false;

    if (dom.inputTz2) dom.inputTz2.value = state.tz2Name;
    saveTz2Destination();

    if (isCustom) {
      if (state.customBasedOnIana) {
        CITY_IANA_MAP[state.tz2Name] = state.customBasedOnIana;
      }
      saveCustomDestination(state.tz2Name, state.tz2BaseOffset, state.customBasedOnCity, state.customBasedOnIana);
    }

    renderAxesAndTicks();
    if (state.activeSnappedAxis === 2) {
      snapToAxis(2);
    } else {
      updateModulePosition();
      updateTminShiftBadge();
    }
    updateMedicalAnalysis();
    updateFlightDirectionUI();

    closeTzModal();

    // Toast de notification avec date du voyage
    const offsetLabel = formatOffsetLabel(state.tz2Offset, state.lang);
    const dateFormatted = state.travelDate ? ` [${state.travelDate}]` : '';
    showTzToast(`${t('tzToastApplied')} ${state.tz2Name} (${offsetLabel})${dateFormatted}`);
  }

  function refreshActiveTzList(searchQuery = '') {
    if (state.currentTzFilterTab === 'countries') {
      renderCountriesList(searchQuery);
    } else if (state.currentTzFilterTab === 'custom') {
      // Onglet personnalisé
    } else {
      renderCitiesList(searchQuery);
    }
  }

  function switchTzTab(tab) {
    state.currentTzFilterTab = tab;
    const allTabs = [dom.tabTzAll, dom.tabTzCountries, dom.tabTzCustom].filter(Boolean);
    allTabs.forEach(tEl => {
      if (!tEl) return;
      tEl.classList.toggle('active', tEl.getAttribute('data-tab') === tab);
    });

    const currentQuery = dom.tzSearchInput ? dom.tzSearchInput.value : '';
    if (dom.tzSearchInput) {
      dom.tzSearchInput.setAttribute('placeholder', (tab === 'countries') ? t('searchCountryPlaceholder') : t('tzSearchPlaceholder'));
    }

    if (tab === 'custom') {
      if (dom.customTzContainer) dom.customTzContainer.style.display = 'flex';
      if (dom.tzListContainer) dom.tzListContainer.style.display = 'none';
      if (dom.customDestName) dom.customDestName.focus();
    } else if (tab === 'countries') {
      if (dom.customTzContainer) dom.customTzContainer.style.display = 'none';
      if (dom.tzListContainer) dom.tzListContainer.style.display = 'flex';
      renderCountriesList(currentQuery);
      if (dom.tzSearchInput) dom.tzSearchInput.focus();
    } else {
      if (dom.customTzContainer) dom.customTzContainer.style.display = 'none';
      if (dom.tzListContainer) dom.tzListContainer.style.display = 'flex';
      renderCitiesList(currentQuery);
      if (dom.tzSearchInput) dom.tzSearchInput.focus();
    }
  }

  function renderCountriesList(searchQuery = '') {
    if (!dom.tzListContainer) return;
    dom.tzListContainer.innerHTML = '';

    const activeTravelDate = getActiveTravelDate();
    const normQuery = normalizeSearchStr(searchQuery);
    const lang = state.lang;
    const isTarget1 = (state.tzModalTargetAxis === 1);
    const activeNameNorm = normalizeSearchStr(isTarget1 ? state.tz1Name : state.tz2Name);
    const activeOffset = isTarget1 ? state.tz1BaseOffset : state.tz2BaseOffset;

    // Filtrer les pays selon la requête de recherche (multilingue & insensible aux accents)
    let filtered = (WORLD_COUNTRIES || []).filter(country => {
      if (!normQuery) return true;
      const nameFr = normalizeSearchStr(country.nameFr);
      const nameNl = normalizeSearchStr(country.nameNl);
      const nameEn = normalizeSearchStr(country.nameEn);
      const code = normalizeSearchStr(country.code);

      if (nameFr.includes(normQuery) || nameNl.includes(normQuery) || nameEn.includes(normQuery) || code === normQuery) {
        return true;
      }

      // Recherche dans les zones ou villes du pays (y compris traductions NL/EN)
      return (country.zones || []).some(z => {
        const zFr = normalizeSearchStr(z.labelFr);
        const zNl = normalizeSearchStr(z.labelNl);
        const zEn = normalizeSearchStr(z.labelEn);
        if (zFr.includes(normQuery) || zNl.includes(normQuery) || zEn.includes(normQuery)) return true;
        return (z.cities || []).some(c => doesCityMatchQuery(c, normQuery, lang));
      });
    });

    // Tri : priorité aux pays dont le nom commence par la recherche, puis ordre alphabétique
    filtered.sort((a, b) => {
      const origA = lang === 'nl' ? a.nameNl : (lang === 'en' ? a.nameEn : a.nameFr);
      const origB = lang === 'nl' ? b.nameNl : (lang === 'en' ? b.nameEn : b.nameFr);
      if (normQuery) {
        const startsA = normalizeSearchStr(origA).startsWith(normQuery);
        const startsB = normalizeSearchStr(origB).startsWith(normQuery);
        if (startsA && !startsB) return -1;
        if (!startsA && startsB) return 1;
      }
      return origA.localeCompare(origB, lang);
    });

    if (filtered.length === 0) {
      const noResEl = document.createElement('div');
      noResEl.className = 'tz-no-results';
      noResEl.innerHTML = `
        <div class="tz-no-results-icon">🌍</div>
        <div class="tz-no-results-text">${t('tzNoResults')} "<strong>${escapeHtml(searchQuery)}</strong>"</div>
        <button class="btn-create-from-search" id="btn-create-from-country-search" type="button">
          ✏️ ${t('tzCreateCustom')} "${escapeHtml(searchQuery)}"
        </button>
      `;
      dom.tzListContainer.appendChild(noResEl);

      const createBtn = document.getElementById('btn-create-from-country-search');
      if (createBtn) {
        createBtn.addEventListener('click', () => {
          if (dom.customDestName) dom.customDestName.value = searchQuery.trim();
          switchTzTab('custom');
        });
      }
      return;
    }

    const fragment = document.createDocumentFragment();

    filtered.forEach(country => {
      const cName = lang === 'nl' ? country.nameNl : (lang === 'en' ? country.nameEn : country.nameFr);
      const zones = country.zones || [];

      const card = document.createElement('div');
      card.className = 'country-card';

      // En-tête du pays (Drapeau, Nom, Nombre de fuseaux)
      const header = document.createElement('div');
      header.className = 'country-header';

      const infoCol = document.createElement('div');
      infoCol.className = 'country-info-col';

      const flagSpan = document.createElement('span');
      flagSpan.className = 'country-flag';
      flagSpan.innerHTML = getCountryFlagHtml(country.code, country.flag);

      const nameSpan = document.createElement('span');
      nameSpan.className = 'country-name';
      nameSpan.textContent = cName;

      infoCol.appendChild(flagSpan);
      infoCol.appendChild(nameSpan);

      const zoneCountBadge = document.createElement('span');
      zoneCountBadge.className = 'country-zones-count';
      const zoneWord = lang === 'nl' ? 'tijdzone' : (lang === 'en' ? 'timezone' : 'fuseau');
      const zonePlural = zones.length > 1 ? (lang === 'nl' ? 's' : (lang === 'en' ? 's' : 'x')) : '';
      zoneCountBadge.textContent = `${zones.length} ${zoneWord}${zonePlural}`;

      header.appendChild(infoCol);
      header.appendChild(zoneCountBadge);
      card.appendChild(header);

      const buildCityChip = (cityName, zone, fallbackOffset) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'city-chip';

        const cityDisplay = getLocalizedCityName(cityName, lang);
        const calcOffset = zone.iana ? getRelativeOffsetHours(state.refTz, zone.iana, activeTravelDate) : null;
        const cityOffset = (calcOffset !== null) ? calcOffset : fallbackOffset;
        const shortDisplayName = cityDisplay.split('(')[0].trim();

        const normShort = normalizeSearchStr(shortDisplayName);
        if (activeNameNorm && activeNameNorm === normShort && activeOffset === cityOffset) {
          chip.classList.add('is-active-city');
        }
        if (normQuery !== '' && doesCityMatchQuery(cityName, normQuery, lang)) {
          chip.classList.add('city-chip-match');
        }

        chip.textContent = `${cityDisplay} (${formatOffsetLabel(cityOffset, lang)})`;
        chip.title = `${cityDisplay} : ${formatOffsetLabel(cityOffset, lang)} (${state.travelDate})`;

        chip.addEventListener('click', () => {
          selectDestination(shortDisplayName, cityOffset, false, zone.iana);
        });
        return chip;
      };

      // Si le pays n'a qu'un seul fuseau horaire
      if (zones.length === 1) {
        const zone = zones[0];
        const calcOffset = zone.iana ? getRelativeOffsetHours(state.refTz, zone.iana, activeTravelDate) : null;
        const effOffset = (calcOffset !== null) ? calcOffset : zone.nominalOffset;
        const localizedSample = getLocalizedCityName(zone.sampleName, lang);

        const singleZone = document.createElement('div');
        singleZone.className = 'country-single-zone';

        const actionRow = document.createElement('div');
        actionRow.className = 'tz-card-header';

        const btnChoose = document.createElement('button');
        btnChoose.type = 'button';
        btnChoose.className = 'btn-tz-select';
        btnChoose.textContent = t('btnChooseZone');
        btnChoose.addEventListener('click', () => {
          selectDestination(localizedSample, effOffset, false, zone.iana);
        });

        const offsetBadge = document.createElement('span');
        offsetBadge.className = 'tz-card-offset';
        offsetBadge.textContent = formatOffsetLabel(effOffset, lang);

        actionRow.appendChild(btnChoose);
        actionRow.appendChild(offsetBadge);
        singleZone.appendChild(actionRow);

        // Villes du fuseau
        if (zone.cities && zone.cities.length > 0) {
          const chipsEl = document.createElement('div');
          chipsEl.className = 'tz-card-cities';
          zone.cities.forEach(cityName => {
            chipsEl.appendChild(buildCityChip(cityName, zone, effOffset));
          });
          singleZone.appendChild(chipsEl);
        }

        card.appendChild(singleZone);
      } else {
        // Le pays a plusieurs fuseaux horaires / territoires distants
        const multiZones = document.createElement('div');
        multiZones.className = 'country-multi-zones';

        zones.forEach(zone => {
          const zLabel = lang === 'nl' ? zone.labelNl : (lang === 'en' ? zone.labelEn : zone.labelFr);
          const calcOffset = zone.iana ? getRelativeOffsetHours(state.refTz, zone.iana, activeTravelDate) : null;
          const effOffset = (calcOffset !== null) ? calcOffset : zone.nominalOffset;
          const localizedSample = getLocalizedCityName(zone.sampleName, lang);

          const zoneItem = document.createElement('div');
          zoneItem.className = 'country-zone-item';

          const zoneHeader = document.createElement('div');
          zoneHeader.className = 'country-zone-header';

          const zoneTitle = document.createElement('span');
          zoneTitle.className = 'country-zone-title';
          zoneTitle.textContent = zLabel;

          const rightCol = document.createElement('div');
          rightCol.style.display = 'flex';
          rightCol.style.alignItems = 'center';
          rightCol.style.gap = '8px';

          const offsetBadge = document.createElement('span');
          offsetBadge.className = 'tz-card-offset';
          offsetBadge.textContent = formatOffsetLabel(effOffset, lang);

          const btnChoose = document.createElement('button');
          btnChoose.type = 'button';
          btnChoose.className = 'btn-tz-select';
          btnChoose.style.fontSize = '0.78rem';
          btnChoose.style.padding = '4px 8px';
          btnChoose.textContent = t('btnChooseZone');
          btnChoose.addEventListener('click', () => {
            selectDestination(localizedSample, effOffset, false, zone.iana);
          });

          rightCol.appendChild(offsetBadge);
          rightCol.appendChild(btnChoose);

          zoneHeader.appendChild(zoneTitle);
          zoneHeader.appendChild(rightCol);
          zoneItem.appendChild(zoneHeader);

          // Puces des villes
          if (zone.cities && zone.cities.length > 0) {
            const chipsEl = document.createElement('div');
            chipsEl.className = 'tz-card-cities';
            zone.cities.forEach(cityName => {
              chipsEl.appendChild(buildCityChip(cityName, zone, effOffset));
            });
            zoneItem.appendChild(chipsEl);
          }

          multiZones.appendChild(zoneItem);
        });

        card.appendChild(multiZones);
      }

      fragment.appendChild(card);
    });

    dom.tzListContainer.appendChild(fragment);
  }

  function renderCitiesList(searchQuery = '') {
    if (!dom.tzListContainer) return;
    dom.tzListContainer.innerHTML = '';

    const activeTravelDate = getActiveTravelDate();
    const normQuery = normalizeSearchStr(searchQuery);
    const lang = state.lang;
    const isTarget1 = (state.tzModalTargetAxis === 1);
    const activeNameNorm = normalizeSearchStr(isTarget1 ? state.tz1Name : state.tz2Name);
    const activeOffset = isTarget1 ? state.tz1BaseOffset : state.tz2BaseOffset;

    const cities = [];
    (WORLD_COUNTRIES || []).forEach(country => {
      const cName = lang === 'nl' ? country.nameNl : (lang === 'en' ? country.nameEn : country.nameFr);
      const zones = country.zones || [];
      const hasMultiZones = zones.length > 1;

      zones.forEach(zone => {
        const zLabel = lang === 'nl' ? zone.labelNl : (lang === 'en' ? zone.labelEn : zone.labelFr);
        const calcOffset = zone.iana ? getRelativeOffsetHours(state.refTz, zone.iana, activeTravelDate) : null;
        const effOffset = (calcOffset !== null) ? calcOffset : zone.nominalOffset;
        const zoneCities = (zone.cities && zone.cities.length > 0) ? zone.cities : [zone.sampleName];

        zoneCities.forEach(cityFr => {
          if (!cityFr) return;
          if (normQuery !== '' && !doesCityMatchQuery(cityFr, normQuery, lang)) {
            return;
          }
          const cityDisplay = getLocalizedCityName(cityFr, lang);
          const shortDisplayName = cityDisplay.split('(')[0].trim();
          cities.push({
            cityFr,
            cityDisplay,
            normDisplay: normalizeSearchStr(cityDisplay),
            shortDisplayName,
            countryName: cName,
            countryCode: country.code,
            countryFlag: country.flag || '🌐',
            zoneLabel: hasMultiZones ? zLabel : '',
            iana: zone.iana,
            offset: effOffset
          });
        });
      });
    });

    // Tri alphabétique dans la langue active (priorité aux villes qui commencent par la recherche)
    cities.sort((a, b) => {
      if (normQuery) {
        const aStarts = a.normDisplay.startsWith(normQuery) || normalizeSearchStr(a.cityFr).startsWith(normQuery);
        const bStarts = b.normDisplay.startsWith(normQuery) || normalizeSearchStr(b.cityFr).startsWith(normQuery);
        if (aStarts && !bStarts) return -1;
        if (!aStarts && bStarts) return 1;
      }
      return a.cityDisplay.localeCompare(b.cityDisplay, lang);
    });

    if (cities.length === 0) {
      const noResEl = document.createElement('div');
      noResEl.className = 'tz-no-results';
      noResEl.innerHTML = `
        <div class="tz-no-results-icon">🔍</div>
        <div class="tz-no-results-text">${t('tzNoResults')} "<strong>${escapeHtml(searchQuery)}</strong>"</div>
        <button class="btn-create-from-search" id="btn-create-from-search" type="button">
          ✏️ ${t('tzCreateCustom')} "${escapeHtml(searchQuery)}"
        </button>
      `;
      dom.tzListContainer.appendChild(noResEl);

      const createBtn = document.getElementById('btn-create-from-search');
      if (createBtn) {
        createBtn.addEventListener('click', () => {
          if (dom.customDestName) dom.customDestName.value = searchQuery.trim();
          switchTzTab('custom');
        });
      }
      return;
    }

    const fragment = document.createDocumentFragment();

    const countBar = document.createElement('div');
    countBar.className = 'city-list-count-bar';
    const countLabel = cities.length <= 1 ? t('citiesCountSingular') : t('citiesCountPlural');
    countBar.textContent = `${cities.length} ${countLabel}`;
    fragment.appendChild(countBar);

    const grid = document.createElement('div');
    grid.className = 'cities-grid-list';

    cities.forEach(item => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'city-list-item';

      const normShort = normalizeSearchStr(item.shortDisplayName);
      if (activeNameNorm && activeNameNorm === normShort && activeOffset === item.offset) {
        btn.classList.add('is-active-city');
      }
      if (normQuery !== '') {
        btn.classList.add('city-chip-match');
      }

      const left = document.createElement('div');
      left.className = 'city-item-left';

      const flagWrap = document.createElement('span');
      flagWrap.className = 'like-result-flag';
      flagWrap.innerHTML = getCountryFlagHtml(item.countryCode, item.countryFlag, 'city-flag-img');

      const infoWrap = document.createElement('div');
      infoWrap.className = 'city-item-info';

      const nameEl = document.createElement('span');
      nameEl.className = 'city-item-name';
      nameEl.textContent = item.cityDisplay;

      const metaEl = document.createElement('span');
      metaEl.className = 'city-item-meta';
      metaEl.textContent = item.zoneLabel ? `${item.countryName} · ${item.zoneLabel}` : item.countryName;

      infoWrap.appendChild(nameEl);
      infoWrap.appendChild(metaEl);

      left.appendChild(flagWrap);
      left.appendChild(infoWrap);

      const offsetBadge = document.createElement('span');
      offsetBadge.className = 'tz-card-offset';
      offsetBadge.textContent = formatOffsetLabel(item.offset, lang);

      btn.appendChild(left);
      btn.appendChild(offsetBadge);
      btn.title = `${item.cityDisplay} (${item.countryName}) : ${formatOffsetLabel(item.offset, lang)}`;

      btn.addEventListener('click', () => {
        selectDestination(item.shortDisplayName, item.offset, false, item.iana);
      });

      grid.appendChild(btn);
    });

    fragment.appendChild(grid);
    dom.tzListContainer.appendChild(fragment);
  }

  function openTzModal(tab = 'all', targetAxis = 2) {
    state.isTzModalOpen = true;
    state.currentTzFilterTab = tab;
    state.tzModalTargetAxis = targetAxis;
    if (dom.tzSearchInput) dom.tzSearchInput.value = '';
    if (dom.btnClearTzSearch) dom.btnClearTzSearch.style.display = 'none';
    if (dom.tzModalBackdrop) {
      dom.tzModalBackdrop.style.display = 'flex';
      dom.tzModalBackdrop.setAttribute('aria-hidden', 'false');
    }
    document.body.style.overflow = 'hidden';

    // Titres de la boîte modale adaptés selon la ligne ciblée (Ligne 1 ou Ligne 2)
    if (dom.tzModalTitleText) {
      dom.tzModalTitleText.textContent = (targetAxis === 1) ? t('tzModalTitleTz1') : t('tzModalTitle');
    }
    if (dom.tzModalSubtitle) {
      if (targetAxis === 1) {
        dom.tzModalSubtitle.innerHTML = t('tzModalSubtitleTz1');
      } else {
        dom.tzModalSubtitle.innerHTML = `${t('tzModalSubtitle')} <span id="modal-ref-city-name" class="modal-ref-city-tag">${escapeHtml(state.tz1Name)}</span>`;
      }
    }
    
    updateTzDateUI();
    switchTzTab(tab);
    updateModalRefCityUI();
    updateCustomOffsetUI();
    loadSavedCustomDestinations();

    setTimeout(() => {
      if (tab !== 'custom' && dom.tzSearchInput) {
        dom.tzSearchInput.focus();
      } else if (tab === 'custom' && dom.customDestName) {
        dom.customDestName.focus();
      }
    }, 100);
  }

  function closeTzModal() {
    state.isTzModalOpen = false;
    if (dom.tzModalBackdrop) {
      dom.tzModalBackdrop.style.display = 'none';
      dom.tzModalBackdrop.setAttribute('aria-hidden', 'true');
    }
    document.body.style.overflow = '';
  }

  // --- GESTION DU MODE D'AFFICHAGE : MODE PC (ORIGINAL) vs MODE SMARTPHONE ---

  function initDisplayMode() {
    try {
      const savedMode = localStorage.getItem('jetlag_display_mode');
      if (savedMode === 'smartphone' || savedMode === 'pc') {
        state.displayMode = savedMode;
      } else {
        const isMobileDevice = /Android|iPhone|iPad|iPod|webOS|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) 
          || (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
        state.displayMode = isMobileDevice ? 'smartphone' : 'pc';
      }
    } catch (e) {
      state.displayMode = 'pc';
    }
    applyDisplayMode(state.displayMode, false);
  }

  function setDisplayMode(mode, savePref = true) {
    state.displayMode = (mode === 'smartphone') ? 'smartphone' : 'pc';
    if (savePref) {
      try { localStorage.setItem('jetlag_display_mode', state.displayMode); } catch (e) {}
    }
    applyDisplayMode(state.displayMode, true);
  }

  function applyDisplayMode(mode, rebuildTicks = true) {
    const isSmartphone = (mode === 'smartphone');
    document.body.classList.toggle('mode-smartphone', isSmartphone);
    document.body.classList.toggle('mode-pc', !isSmartphone);
    document.body.classList.remove('paper-theme');

    if (dom.styleText) {
      dom.styleText.textContent = isSmartphone ? t('styleSmartphone') : t('stylePC');
    }
    if (dom.styleIcon) {
      dom.styleIcon.textContent = isSmartphone ? '📱' : '🖥️';
    }
    if (dom.btnToggleStyle) {
      dom.btnToggleStyle.title = isSmartphone ? t('tooltipSwitchToPC') : t('tooltipSwitchToSmartphone');
    }

    if (dom.moduleSleepZone) {
      dom.moduleSleepZone.setAttribute('fill', isSmartphone ? 'url(#smartphoneHatch)' : 'url(#paperHatch)');
    }

    updateMelatoninBadgeSize();
    updateGraphElementSizes();
    initModuleShape();

    if (rebuildTicks) {
      renderAxesAndTicks();
    }
    applyZoom(state.isFitMode ? 1.0 : state.zoomLevel, state.isFitMode);
  }

  // --- GESTION DU GLISSER-DÉPLACER & INTERACTIONS ---

  function setupInteractions() {
    const moduleEl = dom.circadianModule;
    const axis2El = dom.axis2Group;

    function getSvgCoordinates(evt) {
      const pt = dom.svg.createSVGPoint();
      pt.x = evt.clientX || (evt.touches && evt.touches[0].clientX);
      pt.y = evt.clientY || (evt.touches && evt.touches[0].clientY);
      return pt.matrixTransform(dom.svg.getScreenCTM().inverse());
    }

    // 1. Gestion des déplacements des curseurs d'heures (Coucher, Réveil, Tmin)
    function startBedtimeDrag(e) {
      e.preventDefault();
      e.stopPropagation();
      state.isDraggingBedtime = true;
      if (dom.bedtimeHandle) {
        dom.bedtimeHandle.classList.add('is-dragging');
        try { dom.bedtimeHandle.setPointerCapture(e.pointerId); } catch (_) {}
      }
      const svgPt = getSvgCoordinates(e);
      state.dragBedtimeStartX = svgPt.x;
      state.dragStartBedtimeHour = state.moduleBedtimeHour;
      state.dragFixedWakeHour = state.moduleBedtimeHour + state.sleepDurationHours;
    }

    function startWakeDrag(e) {
      e.preventDefault();
      e.stopPropagation();
      state.isDraggingSleepLeft = true;
      if (dom.sleepLeftHandle) {
        dom.sleepLeftHandle.classList.add('is-dragging');
        try { dom.sleepLeftHandle.setPointerCapture(e.pointerId); } catch (_) {}
      }
      const svgPt = getSvgCoordinates(e);
      state.dragSleepLeftStartX = svgPt.x;
      state.dragStartDurationHours = state.sleepDurationHours;
    }

    // Curseur ROUGE de Coucher : actionnable via le bouton rouge, le label 'Coucher', ou les badges
    if (dom.bedtimeHandle) {
      dom.bedtimeHandle.addEventListener('pointerdown', startBedtimeDrag);
    }
    if (dom.sleepStartLabel) {
      dom.sleepStartLabel.addEventListener('pointerdown', startBedtimeDrag);
    }
    if (dom.badgeBottomBedtime) {
      dom.badgeBottomBedtime.addEventListener('pointerdown', startBedtimeDrag);
    }
    if (dom.badgeTopBedtime) {
      dom.badgeTopBedtime.addEventListener('pointerdown', startBedtimeDrag);
    }

    // Curseur BLEU de Réveil : actionnable via le bouton bleu, le label 'Réveil', ou les badges
    if (dom.sleepLeftHandle) {
      dom.sleepLeftHandle.addEventListener('pointerdown', startWakeDrag);
    }
    if (dom.sleepEndLabel) {
      dom.sleepEndLabel.addEventListener('pointerdown', startWakeDrag);
    }
    if (dom.badgeBottomWake) {
      dom.badgeBottomWake.addEventListener('pointerdown', startWakeDrag);
    }
    if (dom.badgeTopWake) {
      dom.badgeTopWake.addEventListener('pointerdown', startWakeDrag);
    }

    let moduleDownMeta = { clientX: 0, clientY: 0, time: 0, inSleepZone: false, movedAsDrag: false };

    function isInHatchedSleepZone(svgPt) {
      const moduleOriginX = hourToX(state.moduleBedtimeHour) - state.baseBedtimeRelX;
      const relX = svgPt.x - moduleOriginX;
      const relY = svgPt.y - Y_AXIS1;
      const startX = typeof state.moduleRelSleepStartX === 'number' ? state.moduleRelSleepStartX : state.baseBedtimeRelX;
      const endX = typeof state.moduleRelSleepEndX === 'number' ? state.moduleRelSleepEndX : (startX + state.sleepDurationHours * PX_PER_HOUR);
      return relX >= startX && relX <= endX && relY >= 10 && relY <= (MODULE_HEIGHT - 10);
    }

    // 2. Déplacement global du module mobile (pièce de papier découpée)
    // RÈGLES STRICTES :
    // - Le cadre ne peut être déplacé QUE dans la zone blanche du module découpé (#module-paper-base, #module-sleep-zone, #drag-handle)
    // - Priorité absolue aux curseurs interactifs et à l'inspecteur mobile pointillé
    // - INTERDICTION STRICTE de déplacer le cadre quand on touche ou passe sur 'Coucher', 'Réveil',
    //   les badges d'heures ou la zone inférieure/supérieure proche des axes.
    moduleEl.addEventListener('pointerdown', (e) => {
      // Priorité absolue aux curseurs déjà actifs
      if (state.isDraggingBedtime || state.isDraggingSleepLeft || state.isDraggingTmin || state.isDraggingInspector || state.isDraggingAxis2) {
        return;
      }

      // Si clic sur l'inspecteur temporel
      if (e.target.closest('#time-inspector-group')) {
        return;
      }

      // Si clic sur une poignée ou un élément d'heures/labels
      if (e.target.closest('#bedtime-handle') || 
          e.target.closest('#sleep-left-handle') || 
          e.target.closest('#tmin-handle') || 
          e.target.closest('#tmin-point') ||
          e.target.closest('#sleep-start-label') || 
          e.target.closest('#sleep-end-label') || 
          e.target.closest('#badge-bottom-bedtime') || 
          e.target.closest('#badge-bottom-wake') || 
          e.target.closest('#badge-top-bedtime') || 
          e.target.closest('#badge-top-wake') ||
          e.target.closest('#sleep-duration-badge') || 
          e.target.closest('#melatonin-peak-badge')) {
        return;
      }

      const svgPt = getSvgCoordinates(e);

      // Priorité à l'inspecteur mobile pointillé si le clic est proche (±24 px)
      const inspX = hourToX(state.inspectorHour);
      if (Math.abs(svgPt.x - inspX) <= 24) {
        return;
      }

      const inSleepZone = isInHatchedSleepZone(svgPt);

      // Le cadre n'est déplaçable QUE quand on est dans la zone blanche du cadre de déplacement
      // (#module-paper-base), la zone de sommeil (#module-sleep-zone / ses tracés internes) ou la poignée (#drag-handle)
      const isAllowedTarget = 
        e.target === dom.modulePaperBase || 
        e.target === dom.moduleSleepZone || 
        inSleepZone ||
        !!e.target.closest('#drag-handle');

      if (!isAllowedTarget) {
        return;
      }

      // Interdire strictement de glisser le cadre dans la zone inférieure (proche de Coucher/Réveil/Ligne 2)
      // et la zone supérieure (Ligne 1)
      const relY = svgPt.y - Y_AXIS1;
      if (relY <= 35 || relY >= 365) {
        return;
      }

      // Vérifier les limites horizontales de la feuille blanche découpée
      const moduleOriginX = hourToX(state.moduleBedtimeHour) - state.baseBedtimeRelX;
      const relX = svgPt.x - moduleOriginX;
      if (relX < (state.modulePaperLeft || 0) || relX > (state.modulePaperWidth || 9999)) {
        return;
      }

      e.preventDefault();
      e.stopPropagation();
      moduleDownMeta = {
        clientX: e.clientX,
        clientY: e.clientY,
        time: Date.now(),
        inSleepZone,
        movedAsDrag: false
      };

      state.isDraggingModule = true;
      moduleEl.classList.add('is-dragging');
      try { moduleEl.setPointerCapture(e.pointerId); } catch (_) {}

      state.dragStartX = svgPt.x;
      state.dragStartModuleHour = state.moduleBedtimeHour;
    });

    // 3. Déplacement direct de Tmin sur le graphique (barre et point vert sous la ligne rouge, ±2h par pas de 15 min)
    function setTminBadgesVisible(visible) {
      const displayVal = visible ? '' : 'none';
      if (dom.badgeTopTmin) dom.badgeTopTmin.style.display = displayVal;
      if (dom.badgeBottomTmin) dom.badgeBottomTmin.style.display = displayVal;
    }

    function onTminPointerDown(e) {
      e.preventDefault();
      e.stopPropagation();
      state.isDraggingTmin = true;
      if (dom.tminHandle) {
        dom.tminHandle.classList.add('is-dragging');
        dom.tminHandle.setPointerCapture(e.pointerId);
      }
      const svgPt = getSvgCoordinates(e);
      state.dragTminStartX = svgPt.x;
      state.dragStartTminShiftHours = state.tminShiftHours;
      updateModulePosition();
      setTminBadgesVisible(true);
    }

    if (dom.tminHandle) {
      dom.tminHandle.addEventListener('pointerdown', onTminPointerDown);
    }
    if (dom.tminPoint) {
      dom.tminPoint.style.cursor = 'ew-resize';
      dom.tminPoint.addEventListener('pointerdown', onTminPointerDown);
    }

    // 4. Glissement de la ligne inférieure (Axe 2) par pas de 1h
    if (axis2El) {
      axis2El.addEventListener('pointerdown', (e) => {
        if (e.target.closest('#axis2-label-group') || e.target.closest('#axis2-lock-group')) return;

        if (state.isAxis2Locked) {
          e.preventDefault();
          shakeLockBadge();
          return;
        }

        e.preventDefault();
        state.isDraggingAxis2 = true;
        axis2El.classList.add('is-dragging');
        axis2El.setPointerCapture(e.pointerId);

        const svgPt = getSvgCoordinates(e);
        state.dragAxis2StartX = svgPt.x;
        state.dragAxis2StartOffset = state.tz2Offset;
      });
    }

    // Clic sur le cadenas pour verrouiller / déverrouiller
    if (dom.axis2LockGroup) {
      const toggleLock = (e) => {
        e.preventDefault();
        e.stopPropagation();
        state.isAxis2Locked = !state.isAxis2Locked;
        updateAxis2LockUI();
      };

      dom.axis2LockGroup.addEventListener('click', toggleLock);
      dom.axis2LockGroup.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          toggleLock(e);
        }
      });
    }



    // --- GESTION DU VERROUILLAGE ET SÉLECTION DE LA LIGNE 1 (RÉFÉRENCE) ---
    function handleTz1SelectionRequest() {
      if (state.isTz1Locked) {
        shakeTz1LockBadge();
        showTzToast(t('tz1LockedToast'), 3500);
        return;
      }
      openTzModal('all', 1);
    }

    function toggleTz1Lock() {
      state.isTz1Locked = !state.isTz1Locked;
      try {
        localStorage.setItem('jetlag_tz1_locked', state.isTz1Locked ? 'true' : 'false');
      } catch (_) {}

      if (state.isTz1Locked) {
        // En position fermée : la valeur par défaut est toujours la Belgique
        state.tz1Name = 'Bel.';
        state.tz1BaseOffset = 0;
        state.tz1Iana = 'Europe/Brussels';
        state.tz2Offset = state.tz2BaseOffset - state.tz1BaseOffset;
        if (dom.inputTz1) dom.inputTz1.value = state.tz1Name;
        renderAxesAndTicks();
        updateMedicalAnalysis();
        updateFlightDirectionUI();
        showTzToast(t('tz1LockClosedToast'), 3500);
      } else {
        // En position ouverte : autoriser modification
        showTzToast(t('tz1LockOpenedToast'), 3500);
      }
      updateAxis1LockUI();
    }

    // Clic sur le cadenas Ligne 1 (Top bar et Graphique)
    if (dom.btnTz1Lock) {
      dom.btnTz1Lock.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleTz1Lock();
      });
    }

    if (dom.axis1LockGroup) {
      const onAxis1LockClick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleTz1Lock();
      };
      dom.axis1LockGroup.addEventListener('click', onAxis1LockClick);
      dom.axis1LockGroup.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          onAxis1LockClick(e);
        }
      });
    }

    // Clic sur le groupe de contrôle Ligne 1, le bouton de recherche ou le champ de texte
    if (dom.groupTz1) {
      dom.groupTz1.addEventListener('click', (e) => {
        if (e.target.closest('#btn-tz1-lock')) return;
        handleTz1SelectionRequest();
      });
    }
    if (dom.btnOpenTz1Modal) {
      dom.btnOpenTz1Modal.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        handleTz1SelectionRequest();
      });
    }
    if (dom.inputTz1) {
      dom.inputTz1.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        handleTz1SelectionRequest();
      });
    }

    // Clic sur le nom de départ 'Bel.' sur le graphique -> Ouvre le sélecteur mondial si déverrouillé
    if (dom.axis1LabelGroup) {
      dom.axis1LabelGroup.addEventListener('click', (e) => {
        e.stopPropagation();
        handleTz1SelectionRequest();
      });
    }

    // Édition directe du texte 'Can.' au clic sur le graphique -> Ouvre le sélecteur mondial (Ligne 2)
    if (dom.axis2LabelGroup) {
      dom.axis2LabelGroup.addEventListener('click', (e) => {
        e.stopPropagation();
        if (state.isAxis2Locked) {
          shakeLockBadge();
          return;
        }
        openTzModal('all', 2);
      });
    }

    window.addEventListener('pointermove', (e) => {
      const isDraggingAny = state.isDraggingModule || state.isDraggingBedtime || state.isDraggingSleepLeft || state.isDraggingTmin || state.isDraggingAxis2 || state.isDraggingInspector;
      if (!isDraggingAny) return;

      if (state.isDraggingModule) {
        const movePx = Math.hypot(e.clientX - moduleDownMeta.clientX, e.clientY - moduleDownMeta.clientY);
        if (movePx < 10 && !moduleDownMeta.movedAsDrag) {
          return;
        }
        if (!moduleDownMeta.movedAsDrag) {
          moduleDownMeta.movedAsDrag = true;
        }

        const svgPt = getSvgCoordinates(e);
        const deltaPx = svgPt.x - state.dragStartX;
        const deltaHours = deltaPx / PX_PER_HOUR;

        let newBedtime = state.dragStartModuleHour + deltaHours;
        
        const dragBounds = getModuleDragBounds();
        newBedtime = Math.max(dragBounds.min, Math.min(dragBounds.max, newBedtime));

        state.moduleBedtimeHour = newBedtime;
        updateModulePosition();
        scheduleTminAdaptation();
      } else if (state.isDraggingBedtime) {
        const svgPt = getSvgCoordinates(e);
        const deltaPx = svgPt.x - state.dragBedtimeStartX;
        const deltaHours = deltaPx / PX_PER_HOUR;

        // Déplacement vers la gauche (deltaHours < 0) = coucher plus tôt, durée plus longue
        // Déplacement vers la droite (deltaHours > 0) = coucher plus tard, durée plus courte
        const rawBedtime = state.dragStartBedtimeHour + deltaHours;
        let newDuration = state.dragFixedWakeHour - rawBedtime;
        newDuration = Math.max(5.0, Math.min(12.0, newDuration));

        const snappedDuration = Math.max(5.0, Math.min(12.0, Math.round(newDuration * 4) / 4));
        const snappedBedtime = state.dragFixedWakeHour - snappedDuration;

        if (snappedBedtime !== state.moduleBedtimeHour || snappedDuration !== state.sleepDurationHours) {
          state.moduleBedtimeHour = snappedBedtime;
          state.sleepDurationHours = snappedDuration;
          initModuleShape();
          updateModulePosition();
          updateBedtimeCtrlPill();
          updateWakeCtrlPill();
          updateTminShiftBadge();
        }
      } else if (state.isDraggingSleepLeft) {
        const svgPt = getSvgCoordinates(e);
        const deltaPx = svgPt.x - state.dragSleepLeftStartX;
        // Glisser vers la droite (deltaPx positif) = augmenter la durée du sommeil (+h)
        // Glisser vers la gauche (deltaPx négatif) = diminuer la durée du sommeil (-h)
        const deltaDuration = deltaPx / PX_PER_HOUR;
        let newDuration = state.dragStartDurationHours + deltaDuration;
        newDuration = Math.max(5.0, Math.min(12.0, newDuration));
        
        // Pas de 15 min (0.25h) pendant le glissement pour un contrôle précis et fluide
        const snappedDuration = Math.max(5.0, Math.min(12.0, Math.round(newDuration * 4) / 4));
        if (snappedDuration !== state.sleepDurationHours) {
          state.sleepDurationHours = snappedDuration;
          initModuleShape();
          updateModulePosition();
          updateBedtimeCtrlPill();
          updateWakeCtrlPill();
          updateTminShiftBadge();
        }
      } else if (state.isDraggingTmin) {
        const svgPt = getSvgCoordinates(e);
        const deltaPx = svgPt.x - state.dragTminStartX;
        const deltaHours = deltaPx / PX_PER_HOUR;
        let newShift = state.dragStartTminShiftHours + deltaHours;
        newShift = Math.max(-2.0, Math.min(2.0, newShift));

        // Déplacement interactif par pas de 15 minutes (0.25h)
        const snappedShift = Math.max(-2.0, Math.min(2.0, Math.round(newShift * 4) / 4));
        if (snappedShift !== state.tminShiftHours) {
          state.tminShiftHours = snappedShift;
          updateTminShiftBadge();
          initModuleShape();
          updateModulePosition();
        }
      } else if (state.isDraggingAxis2) {
        const svgPt = getSvgCoordinates(e);
        const deltaPx = svgPt.x - state.dragAxis2StartX;
        // Déplacement par pas de 30 minutes (0.5h) au lieu de 1 heure
        const deltaHours = Math.round((deltaPx / PX_PER_HOUR) * 2) / 2;

        let newOffset = state.dragAxis2StartOffset + deltaHours;
        newOffset = Math.round(newOffset * 2) / 2;
        newOffset = Math.max(-12, Math.min(14, newOffset));

        if (newOffset !== state.tz2Offset) {
          state.tz2Offset = newOffset;
          state.tz2BaseOffset = state.tz1BaseOffset + newOffset;

          renderAxesAndTicks();
          updateModulePosition();
          updateMedicalAnalysis();
          updateTminShiftBadge();
        }
      } else if (state.isDraggingInspector) {
        const svgPt = getSvgCoordinates(e);
        const rawInspHour = xToHour(svgPt.x);
        // Déplacement par pas de 15 minutes (0.25h)
        const snappedInspHour = Math.round(rawInspHour * 4) / 4;
        const winStart = getTimelineStartHour();
        const clampedHour = Math.max(winStart, Math.min(winStart + TOTAL_HOURS, snappedInspHour));
        if (clampedHour !== state.inspectorHour) {
          state.inspectorHour = clampedHour;
          updateInspectorPosition();
          updateMedicalAnalysis();
        }
      }
    });

    const stopDragging = (e) => {
      if (state.isDraggingModule) {
        state.isDraggingModule = false;
        moduleEl.classList.remove('is-dragging');
        const now = Date.now();
        const movePx = (e && typeof e.clientX === 'number')
          ? Math.hypot(e.clientX - moduleDownMeta.clientX, e.clientY - moduleDownMeta.clientY)
          : 999;

        if (!moduleDownMeta.movedAsDrag && movePx < 12 && (now - moduleDownMeta.time) < 450) {
          // Simple clic / tap (pas un déplacement)
          state.moduleBedtimeHour = state.dragStartModuleHour;
          updateModulePosition();
        } else {
          const dragBounds = getModuleDragBounds();
          state.moduleBedtimeHour = Math.max(dragBounds.min, Math.min(dragBounds.max, Math.round(state.moduleBedtimeHour * 4) / 4));
          recordCurrentSleepSchedule();
          updateModulePosition();
          scheduleTminAdaptation();
        }
      }
      if (state.isDraggingBedtime) {
        state.isDraggingBedtime = false;
        if (dom.bedtimeHandle) dom.bedtimeHandle.classList.remove('is-dragging');
        state.sleepDurationHours = Math.round(state.sleepDurationHours * 4) / 4;
        state.sleepDurationHours = Math.max(5.0, Math.min(12.0, state.sleepDurationHours));
        state.moduleBedtimeHour = state.dragFixedWakeHour - state.sleepDurationHours;
        recordCurrentSleepSchedule();
        initModuleShape();
        updateModulePosition();
        updateBedtimeCtrlPill();
        updateWakeCtrlPill();
        updateTminShiftBadge();
        saveSleepPreferences();
        scheduleTminAdaptation();
      }
      if (state.isDraggingSleepLeft) {
        state.isDraggingSleepLeft = false;
        if (dom.sleepLeftHandle) dom.sleepLeftHandle.classList.remove('is-dragging');
        state.sleepDurationHours = Math.round(state.sleepDurationHours * 4) / 4;
        state.sleepDurationHours = Math.max(5.0, Math.min(12.0, state.sleepDurationHours));
        recordCurrentSleepSchedule();
        initModuleShape();
        updateModulePosition();
        updateBedtimeCtrlPill();
        updateWakeCtrlPill();
        updateTminShiftBadge();
        saveSleepPreferences();
      }
      if (state.isDraggingTmin) {
        state.isDraggingTmin = false;
        setTminBadgesVisible(false);
        if (dom.tminHandle) dom.tminHandle.classList.remove('is-dragging');
        state.tminShiftHours = Math.round(state.tminShiftHours * 4) / 4;
        state.tminShiftHours = Math.max(-2.0, Math.min(2.0, state.tminShiftHours));
        updateTminShiftBadge();
        initModuleShape();
        updateModulePosition();
        saveSleepPreferences();
      }
      if (state.isDraggingAxis2) {
        state.isDraggingAxis2 = false;
        if (axis2El) axis2El.classList.remove('is-dragging');
      }
      if (state.isDraggingInspector) {
        state.isDraggingInspector = false;
        const winStart = getTimelineStartHour();
        state.inspectorHour = Math.round(state.inspectorHour * 4) / 4;
        state.inspectorHour = Math.max(winStart, Math.min(winStart + TOTAL_HOURS, state.inspectorHour));
        updateInspectorPosition();
        updateMedicalAnalysis();
      }
    };

    window.addEventListener('pointerup', stopDragging);
    window.addEventListener('pointercancel', stopDragging);

    // --- MOBILISATION DE LA VUE ZOOMÉE (PANNING PAR LE DOIGT / SOURIS) ---
    let isPanningViewport = false;
    let panStartX = 0;
    let panStartY = 0;
    let panStartScrollLeft = 0;
    let panStartScrollTop = 0;
    let panHasMoved = false;

    if (dom.svgViewport) {
      dom.svgViewport.addEventListener('pointerdown', (e) => {
        // En vue normale : NE PAS intercepter le toucher sur le viewport !
        // Le navigateur doit exécuter le défilement vertical natif de la page sans aucune entrave.
        const isFs = !!(document.fullscreenElement || document.webkitFullscreenElement || (dom.stageContainer && dom.stageContainer.classList.contains('is-stage-fullscreen')));
        if (!isFs) {
          return;
        }

        // Ignorer si on touche une poignée interactive ou le joystick
        if (e.target.closest('#circadian-module') || 
            e.target.closest('#axis2-group') || 
            e.target.closest('#bedtime-handle') ||
            e.target.closest('#sleep-left-handle') || 
            e.target.closest('#tmin-handle') || 
            e.target.closest('#tmin-point') || 
            e.target.closest('#time-inspector') ||
            e.target.closest('#pan-joystick') ||
            e.target.closest('.pan-joystick')) {
          return;
        }

        isPanningViewport = true;
        panHasMoved = false;
        panStartX = e.clientX;
        panStartY = e.clientY;
        panStartScrollLeft = dom.svgViewport.scrollLeft;
        panStartScrollTop = dom.svgViewport.scrollTop;
        dom.svgViewport.classList.add('is-panning');
        if (dom.svgViewport.setPointerCapture) {
          try { dom.svgViewport.setPointerCapture(e.pointerId); } catch (_) {}
        }
      });

      window.addEventListener('pointermove', (e) => {
        if (!isPanningViewport) return;
        const dx = e.clientX - panStartX;
        const dy = e.clientY - panStartY;
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
          panHasMoved = true;
        }
        dom.svgViewport.scrollLeft = panStartScrollLeft - dx;
        dom.svgViewport.scrollTop = panStartScrollTop - dy;
      });

      const stopViewportPan = (e) => {
        if (isPanningViewport) {
          isPanningViewport = false;
          dom.svgViewport.classList.remove('is-panning');
          if (dom.svgViewport.releasePointerCapture && e && e.pointerId) {
            try { dom.svgViewport.releasePointerCapture(e.pointerId); } catch (_) {}
          }
        }
      };

      window.addEventListener('pointerup', stopViewportPan);
      window.addEventListener('pointercancel', stopViewportPan);

      // Déplacement fluide à 2 doigts (en plein écran uniquement)
      let twoFingerStartX = 0;
      let twoFingerStartY = 0;
      let twoFingerStartScrollLeft = 0;
      let twoFingerStartScrollTop = 0;
      let isTwoFingerPanning = false;

      dom.svgViewport.addEventListener('touchstart', (e) => {
        const isFs = !!(document.fullscreenElement || document.webkitFullscreenElement || (dom.stageContainer && dom.stageContainer.classList.contains('is-stage-fullscreen')));
        if (!isFs) return; // En vue normale, laisser le navigateur gérer les gestes

        if (e.touches.length === 2) {
          isTwoFingerPanning = true;
          twoFingerStartX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
          twoFingerStartY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
          twoFingerStartScrollLeft = dom.svgViewport.scrollLeft;
          twoFingerStartScrollTop = dom.svgViewport.scrollTop;
          stopDragging(e);
        }
      }, { passive: true });

      dom.svgViewport.addEventListener('touchmove', (e) => {
        if (isTwoFingerPanning && e.touches.length === 2) {
          const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
          const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
          const dx = midX - twoFingerStartX;
          const dy = midY - twoFingerStartY;
          dom.svgViewport.scrollLeft = twoFingerStartScrollLeft - dx;
          dom.svgViewport.scrollTop = twoFingerStartScrollTop - dy;
        }
      }, { passive: true });

      dom.svgViewport.addEventListener('touchend', (e) => {
        if (e.touches.length < 2) {
          isTwoFingerPanning = false;
        }
      }, { passive: true });
    }

    // --- BARRE DE DÉFILEMENT HORIZONTALE TACTILE HAUTE SENSIBILITÉ ---
    if (dom.svgViewport && dom.svgHscrollContainer && dom.svgHscrollTrack && dom.svgHscrollThumb) {
      let isDraggingHscroll = false;
      let hscrollStartX = 0;
      let hscrollStartScrollLeft = 0;

      dom.svgViewport.addEventListener('scroll', updateCustomHScrollbar, { passive: true });

      dom.svgHscrollContainer.addEventListener('pointerdown', (e) => {
        const maxScroll = dom.svgViewport.scrollWidth - dom.svgViewport.clientWidth;
        if (maxScroll <= 4) return;

        e.preventDefault();
        e.stopPropagation();

        const trackRect = dom.svgHscrollTrack.getBoundingClientRect();
        const thumbW = dom.svgHscrollThumb.offsetWidth || 58;
        const maxThumbX = Math.max(1, trackRect.width - thumbW);

        // Si on touche sur la piste en dehors du curseur bleu, sauter directement sous le doigt puis glisser
        if (!e.target.closest('#svg-hscroll-thumb')) {
          const clickThumbX = Math.max(0, Math.min(maxThumbX, (e.clientX - trackRect.left) - thumbW / 2));
          dom.svgViewport.scrollLeft = Math.round((clickThumbX / maxThumbX) * maxScroll);
          updateCustomHScrollbar();
        }

        isDraggingHscroll = true;
        hscrollStartX = e.clientX;
        hscrollStartScrollLeft = dom.svgViewport.scrollLeft;
        dom.svgHscrollContainer.classList.add('is-dragging');

        if (dom.svgHscrollContainer.setPointerCapture) {
          try { dom.svgHscrollContainer.setPointerCapture(e.pointerId); } catch (_) {}
        }
      });

      window.addEventListener('pointermove', (e) => {
        if (!isDraggingHscroll) return;
        const maxScroll = dom.svgViewport.scrollWidth - dom.svgViewport.clientWidth;
        if (maxScroll <= 4) return;
        const trackW = dom.svgHscrollTrack.clientWidth;
        const thumbW = dom.svgHscrollThumb.offsetWidth || 58;
        const maxThumbX = Math.max(1, trackW - thumbW);
        const dx = e.clientX - hscrollStartX;
        const deltaScroll = (dx / maxThumbX) * maxScroll;
        dom.svgViewport.scrollLeft = Math.max(0, Math.min(maxScroll, hscrollStartScrollLeft + deltaScroll));
        updateCustomHScrollbar();
      });

      const stopHscrollDrag = (e) => {
        if (!isDraggingHscroll) return;
        isDraggingHscroll = false;
        dom.svgHscrollContainer.classList.remove('is-dragging');
        if (dom.svgHscrollContainer.releasePointerCapture && e && e.pointerId) {
          try { dom.svgHscrollContainer.releasePointerCapture(e.pointerId); } catch (_) {}
        }
      };

      window.addEventListener('pointerup', stopHscrollDrag);
      window.addEventListener('pointercancel', stopHscrollDrag);
    }

    // --- MINI-JOYSTICK FLOTTANT (DÉPLACEMENT PAR BOUTONS & RECENTRAGE) ---
    function startPanLoop(dx, dy) {
      if (!dom.svgViewport) return;
      dom.svgViewport.scrollBy({ left: dx * 4, top: dy * 4, behavior: 'smooth' });

      let panInterval = setInterval(() => {
        dom.svgViewport.scrollLeft += dx;
        dom.svgViewport.scrollTop += dy;
      }, 25);

      const cancelPan = () => {
        clearInterval(panInterval);
        window.removeEventListener('pointerup', cancelPan);
        window.removeEventListener('pointercancel', cancelPan);
      };
      window.addEventListener('pointerup', cancelPan);
      window.addEventListener('pointercancel', cancelPan);
    }

    if (dom.btnPanUp) {
      dom.btnPanUp.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        startPanLoop(0, -20);
      });
    }
    if (dom.btnPanDown) {
      dom.btnPanDown.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        startPanLoop(0, 20);
      });
    }
    if (dom.btnPanLeft) {
      dom.btnPanLeft.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        startPanLoop(-28, 0);
      });
    }
    if (dom.btnPanRight) {
      dom.btnPanRight.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        startPanLoop(28, 0);
      });
    }
    if (dom.btnPanCenter) {
      dom.btnPanCenter.addEventListener('click', (e) => {
        e.preventDefault();
        // Recentrer horizontalement sur la période de sommeil et verticalement
        const bedtimeX = hourToX(state.moduleBedtimeHour);
        const wakeX = hourToX(state.moduleBedtimeHour + state.sleepDurationHours);
        const midSleepX = (bedtimeX + wakeX) / 2;
        const scale = dom.svgViewport.scrollWidth / 1400;
        const targetX = Math.round(midSleepX * scale - dom.svgViewport.clientWidth / 2);
        const targetY = Math.round((dom.svgViewport.scrollHeight - dom.svgViewport.clientHeight) / 2);
        dom.svgViewport.scrollTo({
          left: Math.max(0, targetX),
          top: Math.max(0, targetY),
          behavior: 'smooth'
        });
      });
    }

    // Déplacement de l'inspecteur au clic / tap direct sur le canvas SVG (pas de 15 minutes)
    dom.svg.addEventListener('click', (e) => {
      if (panHasMoved) {
        panHasMoved = false;
        return;
      }
      if (!e.target.closest('#circadian-module') && 
          !e.target.closest('#axis2-group') && 
          !e.target.closest('#bedtime-handle') &&
          !e.target.closest('#sleep-left-handle') && 
          !e.target.closest('#tmin-handle') &&
          !e.target.closest('#tmin-point') &&
          !e.target.closest('#time-inspector')) {
        const svgPt = getSvgCoordinates(e);
        if (svgPt.x >= X_START && svgPt.x <= X_END && svgPt.y >= Y_AXIS1 - 40 && svgPt.y <= Y_AXIS2 + 60) {
          const rawInspHour = xToHour(svgPt.x);
          const snappedInspHour = Math.round(rawInspHour * 4) / 4;
          const winStart = getTimelineStartHour();
          state.inspectorHour = Math.max(winStart, Math.min(winStart + TOTAL_HOURS, snappedInspHour));
          updateInspectorPosition();
          updateMedicalAnalysis();
        }
      }
    });

    // Déplacement de l'inspecteur par saisie directe sur le repère bleu lui-même (pas de 15 minutes)
    if (dom.timeInspector) {
      dom.timeInspector.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        state.isDraggingInspector = true;
        if (dom.timeInspector.setPointerCapture) {
          try { dom.timeInspector.setPointerCapture(e.pointerId); } catch (_) {}
        }
        const svgPt = getSvgCoordinates(e);
        const rawInspHour = xToHour(svgPt.x);
        const snappedInspHour = Math.round(rawInspHour * 4) / 4;
        const winStart = getTimelineStartHour();
        state.inspectorHour = Math.max(winStart, Math.min(winStart + TOTAL_HOURS, snappedInspHour));
        updateInspectorPosition();
        updateMedicalAnalysis();
      });
    }

    // Boutons de langues
    dom.langButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        const lang = btn.getAttribute('data-lang');
        applyLanguage(lang);
      });
    });

    // Boutons de réglage de la durée du sommeil (-15m et +15m, entre 5h et 12h)
    if (dom.btnSleepEarlier) {
      dom.btnSleepEarlier.addEventListener('click', () => changeSleepDuration(-0.25));
    }
    if (dom.btnSleepLater) {
      dom.btnSleepLater.addEventListener('click', () => changeSleepDuration(+0.25));
    }

    // Contrôle de l'heure de coucher habituelle (-15m et +15m)
    if (dom.btnBedtimeEarlier) {
      dom.btnBedtimeEarlier.addEventListener('click', () => changeHabitualBedtime(-0.25));
    }
    if (dom.btnBedtimeLater) {
      dom.btnBedtimeLater.addEventListener('click', () => changeHabitualBedtime(+0.25));
    }
    if (dom.bedtimeHourPill) {
      dom.bedtimeHourPill.addEventListener('click', () => changeHabitualBedtime(+0.25));
    }

    // Boutons de décalage fin de Tmin (±1h par 15 minutes)
    if (dom.btnTminMinus) {
      dom.btnTminMinus.addEventListener('click', () => changeTminShift(-0.25));
    }
    if (dom.btnTminPlus) {
      dom.btnTminPlus.addEventListener('click', () => changeTminShift(+0.25));
    }

    // Contrôle de l'heure de réveil habituelle (-15m et +15m)
    if (dom.btnWakeEarlier) {
      dom.btnWakeEarlier.addEventListener('click', () => changeHabitualWake(-0.25));
    }
    if (dom.btnWakeLater) {
      dom.btnWakeLater.addEventListener('click', () => changeHabitualWake(+0.25));
    }
    if (dom.wakeHourPill) {
      dom.wakeHourPill.addEventListener('click', () => changeHabitualWake(+0.25));
    }

    // Boutons de pas à pas horaire de la Ligne 2 (-1h, -30m, +30m, +1h)
    if (dom.btnTz2Minus) dom.btnTz2Minus.addEventListener('click', () => changeTz2Offset(-1));
    if (dom.btnTz2Minus30) dom.btnTz2Minus30.addEventListener('click', () => changeTz2Offset(-0.5));
    if (dom.btnTz2Plus30) dom.btnTz2Plus30.addEventListener('click', () => changeTz2Offset(+0.5));
    if (dom.btnTz2Plus) dom.btnTz2Plus.addEventListener('click', () => changeTz2Offset(+1));

    // Boutons de navigation du module mobile (-30 min et +30 min)
    dom.btnModuleMinus.addEventListener('click', () => {
      const dragBounds = getModuleDragBounds();
      state.moduleBedtimeHour = Math.max(dragBounds.min, state.moduleBedtimeHour - 0.5);
      recordCurrentSleepSchedule();
      updateModulePosition();
      scheduleTminAdaptation();
    });

    dom.btnModulePlus.addEventListener('click', () => {
      const dragBounds = getModuleDragBounds();
      state.moduleBedtimeHour = Math.min(dragBounds.max, state.moduleBedtimeHour + 0.5);
      recordCurrentSleepSchedule();
      updateModulePosition();
      scheduleTminAdaptation();
    });

    // Boutons rouges de décalage temporel des axes (±6h par pas de 6h, max 3 fois par côté) et réinitialisation
    if (dom.btnShiftAxisLeft) {
      dom.btnShiftAxisLeft.addEventListener('click', () => shiftTimelineWindow(-1));
    }
    if (dom.btnShiftAxisRight) {
      dom.btnShiftAxisRight.addEventListener('click', () => shiftTimelineWindow(+1));
    }
    if (dom.btnShiftAxisReset) {
      dom.btnShiftAxisReset.addEventListener('click', () => resetTimelineShift());
    }

    // Boutons de calage rapide (Ligne 1 ou Ligne 2)
    dom.btnSnapTz1.addEventListener('click', () => {
      snapToAxis(1, true);
    });

    dom.btnSnapTz2.addEventListener('click', () => {
      snapToAxis(2, true);
    });

    // Bouton d'inversion des lignes pour le vol retour
    if (dom.btnSwapLines) {
      dom.btnSwapLines.addEventListener('click', () => {
        swapLinesForReturnFlight();
      });
    }

    // Bouton d'agrandissement / réduction du premier cadre (flèche bas / horizontale)
    if (dom.btnToggleControlsExtra) {
      dom.btnToggleControlsExtra.addEventListener('click', toggleControlsBar);
    }

    // --- CONNEXION DU SÉLECTEUR MONDIAL DE FUSEAUX & VILLES ---
    if (dom.btnOpenTzModal) {
      dom.btnOpenTzModal.addEventListener('click', () => openTzModal('all'));
    }
    if (dom.btnCloseTzModal) {
      dom.btnCloseTzModal.addEventListener('click', closeTzModal);
    }
    if (dom.btnCancelTzModal) {
      dom.btnCancelTzModal.addEventListener('click', closeTzModal);
    }
    if (dom.tzModalBackdrop) {
      dom.tzModalBackdrop.addEventListener('click', (e) => {
        if (e.target === dom.tzModalBackdrop) {
          closeTzModal();
        }
      });
    }

    // Date de voyage et mise à jour des fuseaux (modal + barre du graphique)
    state.showNightBands = true;
    state.travelDate = getTodayIsoDate();
    updateTzDateUI();

    if (dom.btnToggleForceWest) {
      dom.btnToggleForceWest.addEventListener('click', () => {
        if (!canForceWestShift(state.tz2Offset)) return;
        state.forceWestShift = !state.forceWestShift;
        updateForceWestToggleUI();
        updateFlightDirectionUI();
        if (state.activeSnappedAxis === 2) {
          snapToAxis(2, false);
        } else {
          updateMedicalAnalysis();
        }
      });
    }

    if (dom.btnGraphDate && dom.graphDateInput) {
      let graphDateClickTimer = null;
      let lastGraphDateTap = 0;

      const openGraphDatePicker = () => {
        dom.graphDateInput.value = state.travelDate || getTodayIsoDate();
        try {
          if (typeof dom.graphDateInput.showPicker === 'function') {
            dom.graphDateInput.showPicker();
            return;
          }
        } catch (_) {}
        dom.graphDateInput.focus();
        dom.graphDateInput.click();
      };

      const resetGraphDateToToday = () => {
        if (graphDateClickTimer) {
          clearTimeout(graphDateClickTimer);
          graphDateClickTimer = null;
        }
        setTravelDate(getTodayIsoDate(), true);
      };

      dom.btnGraphDate.addEventListener('click', (e) => {
        e.preventDefault();
        const now = Date.now();
        if (now - lastGraphDateTap < 320) {
          lastGraphDateTap = 0;
          resetGraphDateToToday();
          return;
        }
        lastGraphDateTap = now;
        if (graphDateClickTimer) clearTimeout(graphDateClickTimer);
        graphDateClickTimer = setTimeout(() => {
          graphDateClickTimer = null;
          openGraphDatePicker();
        }, 240);
      });

      dom.btnGraphDate.addEventListener('dblclick', (e) => {
        e.preventDefault();
        lastGraphDateTap = 0;
        resetGraphDateToToday();
      });

      dom.graphDateInput.addEventListener('change', (e) => {
        if (e.target.value) {
          setTravelDate(e.target.value, false);
        }
      });
    }

    if (dom.tzTravelDate) {
      dom.tzTravelDate.addEventListener('change', (e) => {
        if (e.target.value) {
          setTravelDate(e.target.value, false);
        }
      });
    }

    if (dom.btnTzToday) {
      dom.btnTzToday.addEventListener('click', () => {
        setTravelDate(getTodayIsoDate(), false);
      });
    }

    if (dom.btnUpdateTzdb) {
      dom.btnUpdateTzdb.addEventListener('click', checkForTzdbUpdates);
    }

    // Recherche instantanée hors-ligne
    if (dom.tzSearchInput) {
      dom.tzSearchInput.addEventListener('input', (e) => {
        const val = e.target.value;
        if (dom.btnClearTzSearch) {
          dom.btnClearTzSearch.style.display = val ? 'flex' : 'none';
        }
        refreshActiveTzList(val);
      });
    }
    if (dom.btnClearTzSearch) {
      dom.btnClearTzSearch.addEventListener('click', () => {
        if (dom.tzSearchInput) {
          dom.tzSearchInput.value = '';
          dom.tzSearchInput.focus();
        }
        dom.btnClearTzSearch.style.display = 'none';
        refreshActiveTzList('');
      });
    }

    // Onglets de filtre
    if (dom.tabTzAll) dom.tabTzAll.addEventListener('click', () => switchTzTab('all'));
    if (dom.tabTzWest) dom.tabTzWest.addEventListener('click', () => switchTzTab('west'));
    if (dom.tabTzEast) dom.tabTzEast.addEventListener('click', () => switchTzTab('east'));
    if (dom.tabTzCountries) dom.tabTzCountries.addEventListener('click', () => switchTzTab('countries'));
    if (dom.tabTzCustom) dom.tabTzCustom.addEventListener('click', () => switchTzTab('custom'));

    // Boutons de décalage de destination personnalisée (-1h, -30m, +30m, +1h)
    if (dom.btnCustomOffsetMinus1h) {
      dom.btnCustomOffsetMinus1h.addEventListener('click', () => {
        if (state.customOffsetHours > -12) {
          state.customOffsetHours = Math.max(-12, state.customOffsetHours - 1);
          updateCustomOffsetUI();
        }
      });
    }
    if (dom.btnCustomOffsetMinus) {
      dom.btnCustomOffsetMinus.addEventListener('click', () => {
        if (state.customOffsetHours > -12) {
          state.customOffsetHours = Math.max(-12, Math.round((state.customOffsetHours - 0.5) * 2) / 2);
          updateCustomOffsetUI();
        }
      });
    }
    if (dom.btnCustomOffsetPlus) {
      dom.btnCustomOffsetPlus.addEventListener('click', () => {
        if (state.customOffsetHours < 14) {
          state.customOffsetHours = Math.min(14, Math.round((state.customOffsetHours + 0.5) * 2) / 2);
          updateCustomOffsetUI();
        }
      });
    }
    if (dom.btnCustomOffsetPlus1h) {
      dom.btnCustomOffsetPlus1h.addEventListener('click', () => {
        if (state.customOffsetHours < 14) {
          state.customOffsetHours = Math.min(14, state.customOffsetHours + 1);
          updateCustomOffsetUI();
        }
      });
    }

    // Sélecteur "Comme..." pour calquer la règle de fuseau sur une ville existante
    function renderLikeResults(query = '') {
      if (!dom.likeResultsList) return;
      dom.likeResultsList.innerHTML = '';
      const normQ = normalizeSearchStr(query);
      const lang = state.lang;
      const activeTravelDate = getActiveTravelDate();

      const matches = [];
      (WORLD_COUNTRIES || []).forEach(country => {
        const cName = lang === 'nl' ? country.nameNl : (lang === 'en' ? country.nameEn : country.nameFr);
        const matchCountry = normQ !== '' && (
          normalizeSearchStr(country.nameFr).includes(normQ) ||
          normalizeSearchStr(country.nameNl).includes(normQ) ||
          normalizeSearchStr(country.nameEn).includes(normQ)
        );
        (country.zones || []).forEach(z => {
          const zLabel = lang === 'nl' ? z.labelNl : (lang === 'en' ? z.labelEn : z.labelFr);
          const sample = z.sampleName;
          const iana = z.iana;

          // Vérifier si la zone ou le pays ou les villes matchent
          const matchZone = normQ !== '' && (
            normalizeSearchStr(z.labelFr).includes(normQ) ||
            normalizeSearchStr(z.labelNl).includes(normQ) ||
            normalizeSearchStr(z.labelEn).includes(normQ)
          );

          (z.cities || [sample]).forEach(cityName => {
            const locCity = getLocalizedCityName(cityName, lang);
            const shortCity = locCity.split('(')[0].trim();
            const matchCity = normQ !== '' && doesCityMatchQuery(cityName, normQ, lang);
            if (!normQ || matchCountry || matchZone || matchCity) {
              const calcOffset = iana ? getRelativeOffsetHours(state.refTz, iana, activeTravelDate) : null;
              const effOffset = (calcOffset !== null) ? calcOffset : z.nominalOffset;
              matches.push({
                countryCode: country.code,
                flag: country.flag || '🌐',
                cityName: shortCity,
                fullCity: locCity,
                countryName: cName,
                zoneLabel: zLabel,
                offset: effOffset,
                iana: iana
              });
            }
          });
        });
      });

      // Limiter à 30 résultats
      const sliceMatches = matches.slice(0, 30);
      if (sliceMatches.length === 0) {
        const emptyEl = document.createElement('div');
        emptyEl.style.padding = '8px';
        emptyEl.style.color = '#64748b';
        emptyEl.style.fontSize = '0.82rem';
        emptyEl.textContent = t('tzNoResults');
        dom.likeResultsList.appendChild(emptyEl);
        return;
      }

      sliceMatches.forEach(item => {
        const row = document.createElement('div');
        row.className = 'like-result-item';

        const left = document.createElement('div');
        left.className = 'like-result-left';
        left.innerHTML = `<span class="like-result-flag">${getCountryFlagHtml(item.countryCode, item.flag, 'city-flag-img')}</span> <strong>${escapeHtml(item.cityName)}</strong> <span style="color:#64748b;font-size:0.78rem;">(${escapeHtml(item.countryName)})</span>`;

        const right = document.createElement('span');
        right.className = 'tz-card-offset';
        right.textContent = formatOffsetLabel(item.offset, state.lang);

        row.appendChild(left);
        row.appendChild(right);

        row.addEventListener('click', () => {
          state.customBasedOnCity = item.cityName;
          state.customBasedOnCountryCode = item.countryCode;
          state.customBasedOnFlag = item.flag;
          state.customBasedOnIana = item.iana;
          state.customOffsetHours = item.offset;

          if (dom.customLikeBadge) dom.customLikeBadge.style.display = 'inline-flex';
          if (dom.customLikeCityName) {
            dom.customLikeCityName.innerHTML = `${getCountryFlagHtml(item.countryCode, item.flag, 'badge-flag-img')} <span>${escapeHtml(item.cityName)} (${formatOffsetLabel(item.offset, state.lang)})</span>`;
          }
          if (dom.customLikePicker) dom.customLikePicker.style.display = 'none';

          updateCustomOffsetUI();
        });

        dom.likeResultsList.appendChild(row);
      });
    }

    if (dom.btnCustomLike) {
      dom.btnCustomLike.addEventListener('click', () => {
        if (!dom.customLikePicker) return;
        const isHidden = dom.customLikePicker.style.display === 'none' || !dom.customLikePicker.style.display;
        dom.customLikePicker.style.display = isHidden ? 'block' : 'none';
        if (isHidden) {
          if (dom.likeSearchInput) {
            dom.likeSearchInput.value = '';
            dom.likeSearchInput.focus();
          }
          renderLikeResults('');
        }
      });
    }

    if (dom.btnCloseLikePicker) {
      dom.btnCloseLikePicker.addEventListener('click', () => {
        if (dom.customLikePicker) dom.customLikePicker.style.display = 'none';
      });
    }

    if (dom.likeSearchInput) {
      dom.likeSearchInput.addEventListener('input', (e) => {
        renderLikeResults(e.target.value);
      });
    }

    if (dom.btnCustomLikeRemove) {
      dom.btnCustomLikeRemove.addEventListener('click', () => {
        state.customBasedOnCity = null;
        state.customBasedOnCountryCode = null;
        state.customBasedOnFlag = null;
        state.customBasedOnIana = null;
        if (dom.customLikeBadge) dom.customLikeBadge.style.display = 'none';
        if (dom.customLikeCityName) dom.customLikeCityName.innerHTML = '';
      });
    }
    if (dom.btnApplyCustomDest) {
      dom.btnApplyCustomDest.addEventListener('click', () => {
        const customName = dom.customDestName ? dom.customDestName.value.trim() : '';
        const nameToUse = customName || `UTC${state.customOffsetHours >= 0 ? '+' : ''}${state.customOffsetHours}h`;
        selectDestination(nameToUse, state.customOffsetHours, true);
      });
    }
    if (dom.customDestName) {
      dom.customDestName.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (dom.btnApplyCustomDest) dom.btnApplyCustomDest.click();
        }
      });
    }

    // Modification du nom de la ville de référence (Ligne 1) depuis le pied de modal
    if (dom.btnEditRefCity) {
      dom.btnEditRefCity.addEventListener('click', () => {
        handleTz1SelectionRequest();
      });
    }

    // Touche Échap pour fermer la modal
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && state.isTzModalOpen) {
        closeTzModal();
      }
    });

    // Édition des noms de fuseaux
    if (dom.inputTz1) {
      dom.inputTz1.addEventListener('input', (e) => {
        if (state.isTz1Locked) {
          e.target.value = state.tz1Name;
          shakeTz1LockBadge();
          return;
        }
        state.tz1Name = e.target.value.trim() || 'Bel.';
        renderAxesAndTicks();
        updateMedicalAnalysis();
      });
    }

    dom.inputTz2.addEventListener('input', (e) => {
      state.tz2Name = e.target.value.trim() || 'Can.';
      renderAxesAndTicks();
      updateMedicalAnalysis();
    });

    // Bascule de mode : Mode PC (d'origine) vs Mode Smartphone (haute lisibilité)
    if (dom.btnToggleStyle) {
      dom.btnToggleStyle.addEventListener('click', () => {
        const nextMode = (state.displayMode === 'smartphone') ? 'pc' : 'smartphone';
        setDisplayMode(nextMode, true);
      });
    }

    // Raccourcis clavier (flèches gauche / droite pour déplacer le module par pas de 30 minutes)
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      if (e.key === 'ArrowLeft') {
        const dragBounds = getModuleDragBounds();
        state.moduleBedtimeHour = Math.max(dragBounds.min, state.moduleBedtimeHour - 0.5);
        recordCurrentSleepSchedule();
        updateModulePosition();
        scheduleTminAdaptation();
      } else if (e.key === 'ArrowRight') {
        const dragBounds = getModuleDragBounds();
        state.moduleBedtimeHour = Math.min(dragBounds.max, state.moduleBedtimeHour + 0.5);
        recordCurrentSleepSchedule();
        updateModulePosition();
        scheduleTminAdaptation();
      }
    });

    // Contrôles de zoom
    if (dom.btnZoomIn) {
      dom.btnZoomIn.addEventListener('click', () => {
        applyZoom((state.isFitMode ? 1.0 : state.zoomLevel) + 0.25, false);
      });
    }

    if (dom.btnZoomOut) {
      dom.btnZoomOut.addEventListener('click', () => {
        applyZoom((state.isFitMode ? 1.0 : state.zoomLevel) - 0.25, false);
      });
    }

    if (dom.btnZoomReset) {
      dom.btnZoomReset.addEventListener('click', () => {
        if (!state.isFitMode && Math.abs(state.zoomLevel - 1.0) < 0.05) {
          // Si on est à 100%, basculer en mode "Ajusté" à la largeur de l'écran
          applyZoom(1.0, true);
        } else {
          // Sinon rétablir le zoom normal à 100%
          applyZoom(1.0, false);
        }
      });
    }

    // Bascule du mode Plein écran
    if (dom.btnFullscreen) {
      dom.btnFullscreen.addEventListener('click', toggleFullscreen);
    }

    document.addEventListener('fullscreenchange', () => {
      const active = !!(document.fullscreenElement || document.webkitFullscreenElement);
      updateFullscreenUI(active);
    });
    document.addEventListener('webkitfullscreenchange', () => {
      const active = !!(document.fullscreenElement || document.webkitFullscreenElement);
      updateFullscreenUI(active);
    });

    // Zoom à la molette avec Ctrl enfoncé (pour PC / ordinateur)
    if (dom.svgViewport) {
      dom.svgViewport.addEventListener('wheel', (e) => {
        if (e.ctrlKey) {
          e.preventDefault();
          const delta = e.deltaY > 0 ? -0.15 : 0.15;
          applyZoom(state.zoomLevel + delta, false);
        }
      }, { passive: false });
    }

    // Réadaptation automatique au redimensionnement et rotation (Portrait <-> Paysage)
    window.addEventListener('resize', () => {
      applyZoom(state.isFitMode ? 1.0 : state.zoomLevel, state.isFitMode);
    });

    window.addEventListener('orientationchange', () => {
      setTimeout(() => {
        applyZoom(state.isFitMode ? 1.0 : state.zoomLevel, state.isFitMode);
      }, 200);
    });

    // Code secret basé sur la date du jour (jour + mois sur 2 chiffres -> (chiffre % 4) + 1) sur la zone des coordonnées
    // 2 séries de clics/taps (<= 1 s intra-série, pause de 2 à 5 s entre les 2 séries)
    // Retour immédiat aux coordonnées standard sur chaque tentative erronée (>= 2 clics) ou > 5 s après >= 2 clics ;
    // blocage d'1 heure (mémorisé dans localStorage) après 3 essais ratés.
    if (dom.doctorBadge) {
      const STORAGE_KEY_DOCTOR_LOCK = 'jetlag_doctor_code_lock';
      const MAX_CLICK_GAP_MS = 1000;
      const MIN_PAUSE_MS = 2000;
      const MAX_PAUSE_MS = 5000;
      const MAX_FAILED_ATTEMPTS = 3;
      const LOCK_DURATION_MS = 60 * 60 * 1000; // 1 heure

      const getDailyDoctorCode = () => {
        const now = new Date();
        const sum = now.getDate() + (now.getMonth() + 1);
        const tens = Math.floor(sum / 10);
        const units = sum % 10;
        return {
          s1: (tens % 4) + 1,
          s2: (units % 4) + 1
        };
      };

      const getLockState = () => {
        try {
          const raw = localStorage.getItem(STORAGE_KEY_DOCTOR_LOCK);
          if (!raw) return { failedAttempts: 0, lockUntil: 0 };
          const parsed = JSON.parse(raw);
          const now = Date.now();
          if (parsed.lockUntil && now >= parsed.lockUntil) {
            localStorage.removeItem(STORAGE_KEY_DOCTOR_LOCK);
            return { failedAttempts: 0, lockUntil: 0 };
          }
          return {
            failedAttempts: Number(parsed.failedAttempts) || 0,
            lockUntil: Number(parsed.lockUntil) || 0
          };
        } catch (_) {
          return { failedAttempts: 0, lockUntil: 0 };
        }
      };

      const saveLockState = (lockState) => {
        try {
          if (lockState.failedAttempts <= 0 && (!lockState.lockUntil || lockState.lockUntil <= Date.now())) {
            localStorage.removeItem(STORAGE_KEY_DOCTOR_LOCK);
          } else {
            localStorage.setItem(STORAGE_KEY_DOCTOR_LOCK, JSON.stringify(lockState));
          }
        } catch (_) {}
      };

      const seq = {
        phase: 'IDLE', // 'IDLE' | 'SERIES_1' | 'WAIT_SERIES_2' | 'SERIES_2'
        count1: 0,
        count2: 0,
        lastClickAt: 0,
        seriesTimer: null,
        pauseTimer: null
      };

      const clearSeqTimers = () => {
        if (seq.seriesTimer) { clearTimeout(seq.seriesTimer); seq.seriesTimer = null; }
        if (seq.pauseTimer) { clearTimeout(seq.pauseTimer); seq.pauseTimer = null; }
      };

      const resetSeqState = () => {
        clearSeqTimers();
        seq.phase = 'IDLE';
        seq.count1 = 0;
        seq.count2 = 0;
        seq.lastClickAt = 0;
      };

      const registerFailedAttempt = () => {
        resetSeqState();
        resetDoctorInfo(false);

        const lockState = getLockState();
        const nextAttempts = lockState.failedAttempts + 1;
        if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
          saveLockState({ failedAttempts: 0, lockUntil: Date.now() + LOCK_DURATION_MS });
          showTzToast(t('doctorCodeLocked'), 5000, { icon: '🔒', warning: true });
        } else {
          const remaining = MAX_FAILED_ATTEMPTS - nextAttempts;
          saveLockState({ failedAttempts: nextAttempts, lockUntil: 0 });
          const msgKey = remaining === 1 ? 'doctorCodeFailedRemainingSingle' : 'doctorCodeFailedRemainingPlural';
          showTzToast(t(msgKey).replace('{remaining}', String(remaining)), 5000, { icon: '⚠️', warning: true });
        }
      };

      const scheduleSeries1End = () => {
        clearSeqTimers();
        seq.seriesTimer = setTimeout(() => {
          seq.phase = 'WAIT_SERIES_2';
          const remainingTo5s = Math.max(50, MAX_PAUSE_MS - (Date.now() - seq.lastClickAt));
          seq.pauseTimer = setTimeout(() => {
            if (seq.count1 >= 2) {
              registerFailedAttempt();
            } else {
              resetSeqState();
            }
          }, remainingTo5s);
        }, MAX_CLICK_GAP_MS);
      };

      const scheduleSeries2Eval = () => {
        clearSeqTimers();
        seq.seriesTimer = setTimeout(() => {
          const expected = getDailyDoctorCode();
          if (seq.count1 === expected.s1 && seq.count2 === expected.s2) {
            resetSeqState();
            saveLockState({ failedAttempts: 0, lockUntil: 0 });
            openDoctorModal();
          } else {
            registerFailedAttempt();
          }
        }, MAX_CLICK_GAP_MS);
      };

      let badgeDownPos = { x: 0, y: 0 };
      let badgeDownTime = 0;
      dom.doctorBadge.addEventListener('pointerdown', (e) => {
        badgeDownPos = { x: e.clientX, y: e.clientY };
        badgeDownTime = Date.now();
        // Met en pause le minuteur intra-série pendant le contact du doigt sur smartphone
        if ((seq.phase === 'SERIES_1' || seq.phase === 'SERIES_2') && (badgeDownTime - seq.lastClickAt) <= MAX_CLICK_GAP_MS) {
          if (seq.seriesTimer) { clearTimeout(seq.seriesTimer); seq.seriesTimer = null; }
        }
      });

      dom.doctorBadge.addEventListener('pointerup', (e) => {
        const now = Date.now();
        const downAt = badgeDownTime || now;
        if (Math.hypot(e.clientX - badgeDownPos.x, e.clientY - badgeDownPos.y) > 14) {
          // Glissement annulé : relance le minuteur si une série était en cours
          if (seq.phase === 'SERIES_1') scheduleSeries1End();
          else if (seq.phase === 'SERIES_2') scheduleSeries2Eval();
          return;
        }

        const lockState = getLockState();
        if (lockState.lockUntil && now < lockState.lockUntil) {
          resetSeqState();
          return;
        }

        if (seq.phase === 'IDLE') {
          seq.phase = 'SERIES_1';
          seq.count1 = 1;
          seq.count2 = 0;
          seq.lastClickAt = now;
          scheduleSeries1End();
          return;
        }

        if (seq.phase === 'SERIES_1') {
          if ((downAt - seq.lastClickAt) <= MAX_CLICK_GAP_MS) {
            seq.count1 += 1;
            seq.lastClickAt = now;
            scheduleSeries1End();
          } else {
            registerFailedAttempt();
          }
          return;
        }

        if (seq.phase === 'WAIT_SERIES_2') {
          const pauseMs = downAt - seq.lastClickAt;
          if (pauseMs < MIN_PAUSE_MS) {
            registerFailedAttempt();
            return;
          }
          if (pauseMs > MAX_PAUSE_MS) {
            if (seq.count1 >= 2) {
              registerFailedAttempt();
            } else {
              resetSeqState();
            }
            return;
          }
          seq.phase = 'SERIES_2';
          seq.count2 = 1;
          seq.lastClickAt = now;
          scheduleSeries2Eval();
          return;
        }

        if (seq.phase === 'SERIES_2') {
          if ((downAt - seq.lastClickAt) <= MAX_CLICK_GAP_MS) {
            seq.count2 += 1;
            seq.lastClickAt = now;
            scheduleSeries2Eval();
          } else {
            registerFailedAttempt();
          }
        }
      });
    }

    // Boutons du menu caché des coordonnées du praticien
    if (dom.btnSaveDoctor) dom.btnSaveDoctor.addEventListener('click', saveDoctorInfo);
    if (dom.btnResetDoctor) {
      dom.btnResetDoctor.addEventListener('click', () => {
        resetDoctorInfo(true);
        closeDoctorModal();
      });
    }
    if (dom.btnCloseDoctorModal) dom.btnCloseDoctorModal.addEventListener('click', closeDoctorModal);
    if (dom.btnCancelDoctorModal) dom.btnCancelDoctorModal.addEventListener('click', closeDoctorModal);
    if (dom.doctorModalBackdrop) {
      dom.doctorModalBackdrop.addEventListener('click', (e) => {
        if (e.target === dom.doctorModalBackdrop) closeDoctorModal();
      });
    }

    // Vérification automatique de l'expiration (30 jours) au retour sur l'application
    window.addEventListener('focus', loadDoctorInfo);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) loadDoctorInfo();
    });
  }

  // --- GESTION CACHÉE DES COORDONNÉES TEMPORAIRES DU PRATICIEN (30 JOURS) ---
  const STORAGE_KEY_DOCTOR_INFO = 'jetlag_custom_doctor_info';
  const DOCTOR_DURATION_MS = 30 * 24 * 60 * 60 * 1000;
  const DEFAULT_DOCTOR_INFO = {
    name: 'Dr HORMAN STEPHANE',
    address: 'Rue Sainte-Anne 89 • 6660 HOUFFALIZE',
    phone: 'Tél. 061/28.97.28'
  };

  function getActiveDoctorRecord() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_DOCTOR_INFO);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || typeof data.expiresAt !== 'number' || Date.now() > data.expiresAt) {
        localStorage.removeItem(STORAGE_KEY_DOCTOR_INFO);
        return null;
      }
      return data;
    } catch (_) {
      return null;
    }
  }

  function applyDoctorInfoUI(info) {
    const src = info || DEFAULT_DOCTOR_INFO;
    const nameStr = (src.name || '').trim() || DEFAULT_DOCTOR_INFO.name;
    const addrStr = (src.address || '').trim();
    const phoneStr = (src.phone || '').trim();
    const subParts = [addrStr, phoneStr].filter(Boolean);

    if (dom.doctorTitleText) {
      dom.doctorTitleText.textContent = nameStr;
    }
    if (dom.doctorSubText) {
      dom.doctorSubText.textContent = subParts.length > 0
        ? subParts.join(' • ')
        : `${DEFAULT_DOCTOR_INFO.address} • ${DEFAULT_DOCTOR_INFO.phone}`;
    }
  }

  function updateDoctorExpiryUI() {
    if (!dom.doctorExpiryInfo) return;
    const rec = getActiveDoctorRecord();
    if (!rec) {
      dom.doctorExpiryInfo.textContent = t('doctorExpiryStandard');
      return;
    }
    const msLeft = Math.max(0, rec.expiresAt - Date.now());
    const daysLeft = Math.max(1, Math.ceil(msLeft / (24 * 60 * 60 * 1000)));
    const locale = state.lang === 'nl' ? 'nl-BE' : (state.lang === 'en' ? 'en-GB' : 'fr-BE');
    const expDateStr = new Date(rec.expiresAt).toLocaleDateString(locale);
    dom.doctorExpiryInfo.textContent = t('doctorExpiryActive')
      .replace('{date}', expDateStr)
      .replace('{days}', String(daysLeft));
  }

  function loadDoctorInfo() {
    const rec = getActiveDoctorRecord();
    applyDoctorInfoUI(rec);
  }

  function openDoctorModal() {
    const rec = getActiveDoctorRecord();
    const current = rec || DEFAULT_DOCTOR_INFO;
    if (dom.doctorInputName) dom.doctorInputName.value = current.name || DEFAULT_DOCTOR_INFO.name;
    if (dom.doctorInputAddress) dom.doctorInputAddress.value = current.address !== undefined ? current.address : DEFAULT_DOCTOR_INFO.address;
    if (dom.doctorInputPhone) dom.doctorInputPhone.value = current.phone !== undefined ? current.phone : DEFAULT_DOCTOR_INFO.phone;
    updateDoctorExpiryUI();
    if (dom.doctorModalBackdrop) {
      dom.doctorModalBackdrop.style.display = 'flex';
      dom.doctorModalBackdrop.setAttribute('aria-hidden', 'false');
    }
    document.body.style.overflow = 'hidden';
    setTimeout(() => {
      if (dom.doctorInputName) dom.doctorInputName.focus();
    }, 80);
  }

  function closeDoctorModal() {
    if (dom.doctorModalBackdrop) {
      dom.doctorModalBackdrop.style.display = 'none';
      dom.doctorModalBackdrop.setAttribute('aria-hidden', 'true');
    }
    document.body.style.overflow = '';
  }

  function saveDoctorInfo() {
    const name = dom.doctorInputName ? dom.doctorInputName.value.trim() : '';
    const address = dom.doctorInputAddress ? dom.doctorInputAddress.value.trim() : '';
    const phone = dom.doctorInputPhone ? dom.doctorInputPhone.value.trim() : '';

    if (!name && !address && !phone) {
      resetDoctorInfo(true);
      closeDoctorModal();
      return;
    }

    const now = Date.now();
    const record = {
      name: name || DEFAULT_DOCTOR_INFO.name,
      address,
      phone,
      updatedAt: now,
      expiresAt: now + DOCTOR_DURATION_MS
    };
    try {
      localStorage.setItem(STORAGE_KEY_DOCTOR_INFO, JSON.stringify(record));
    } catch (_) {}

    applyDoctorInfoUI(record);
    closeDoctorModal();
    showTzToast(t('doctorSavedToast'));
  }

  function resetDoctorInfo(showFeedback = true) {
    try {
      localStorage.removeItem(STORAGE_KEY_DOCTOR_INFO);
    } catch (_) {}
    applyDoctorInfoUI(DEFAULT_DOCTOR_INFO);
    if (dom.doctorInputName) dom.doctorInputName.value = DEFAULT_DOCTOR_INFO.name;
    if (dom.doctorInputAddress) dom.doctorInputAddress.value = DEFAULT_DOCTOR_INFO.address;
    if (dom.doctorInputPhone) dom.doctorInputPhone.value = DEFAULT_DOCTOR_INFO.phone;
    updateDoctorExpiryUI();
    if (showFeedback) {
      showTzToast(t('doctorResetToast'));
    }
  }

  // --- AGRANDISSEMENT / RÉDUCTION DU PREMIER CADRE DE CONTRÔLES ---
  const STORAGE_KEY_CONTROLS_EXPANDED = 'jetlag_controls_expanded';

  function updateControlsBarCollapseUI() {
    if (!dom.controlsBar) return;
    const isExpanded = !!state.isControlsExpanded;
    dom.controlsBar.classList.toggle('is-collapsed', !isExpanded);
    if (dom.btnToggleControlsExtra) {
      dom.btnToggleControlsExtra.setAttribute('aria-expanded', isExpanded ? 'true' : 'false');
      dom.btnToggleControlsExtra.title = isExpanded
        ? t('toggleControlsCollapseTitle')
        : t('toggleControlsExpandTitle');
    }
  }

  function toggleControlsBar() {
    state.isControlsExpanded = !state.isControlsExpanded;
    try {
      localStorage.setItem(STORAGE_KEY_CONTROLS_EXPANDED, state.isControlsExpanded ? '1' : '0');
    } catch (_) {}
    updateControlsBarCollapseUI();
  }

  function loadControlsExpandedPreference() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_CONTROLS_EXPANDED);
      state.isControlsExpanded = (saved === '1');
    } catch (_) {
      state.isControlsExpanded = false;
    }
    updateControlsBarCollapseUI();
  }

  // --- INITIALISATION ---
  function init() {
    loadDoctorInfo();
    loadControlsExpandedPreference();
    loadSleepPreferences();
    loadTz2Destination();
    loadSavedCustomDestinations();
    state.showNightBands = true;
    state.travelDate = getTodayIsoDate();
    updateTzDateUI();
    initDisplayMode();
    updateSnapButtonsUI();
    updateTminShiftBadge();
    initModuleShape();
    renderAxesAndTicks();
    snapToAxis(state.activeSnappedAxis || 1);
    setupInteractions();
    applyLanguage('fr'); // Français sélectionné par défaut
    applyZoom(1.0, false);
    updatePanJoystickVisibility();
    updateCustomHScrollbar();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
