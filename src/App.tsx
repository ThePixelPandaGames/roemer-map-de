import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  type Auth,
  GoogleAuthProvider,
  signInWithPopup,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
  deleteUser
} from 'firebase/auth';
import {
  getFirestore,
  type Firestore,
  doc,
  onSnapshot,
  setDoc,
  deleteDoc,
  serverTimestamp
} from 'firebase/firestore';

// ============================================================================
// TYPESCRIPT-TYPEN FÜR KATALOG, PROFIL, KARTE & FILTER
// ============================================================================
type Language = 'de' | 'en';
type MapMode = 'leaflet' | 'canvas';
type StartType = 'none' | 'spot' | 'address';
type HomeKind = 'home' | 'hotel';
type LegalTab = 'imprint' | 'privacy' | 'credits';

interface RomanSite {
  id: string;
  name: string;
  city: string;
  region: string;
  category: string;
  lat: number;
  lng: number;
  isFree: boolean;
  priceEur: number;
  xp: number;
  website: string;
  image?: string;
  imageCredit?: string;
  description: string;
  descriptionEn: string;
}

interface RomanRank {
  level: number;
  title: string;
  titleEn: string;
  latin: string;
  minXp: number;
  icon: string;
  desc: string;
  descEn: string;
}

interface HomeAddress {
  label: string;
  lat: number;
  lng: number;
  kind: HomeKind;
}

interface MemberProfile {
  uid: string;
  email: string;
  displayName: string;
}

interface UserPersistedState {
  itinerary: string[];
  visited: string[];
  startType: StartType;
  startSpotId: string;
  homeAddress: HomeAddress | null;
}

interface FilterState {
  search: string;
  region: string;
  price: 'all' | 'free' | 'paid';
  category: string;
}

interface GeocodeSuggestion {
  label: string;
  lat: number;
  lng: number;
}

interface SiteCluster {
  x: number;
  y: number;
  lat: number;
  lng: number;
  sites: RomanSite[];
}

declare global {
  interface Window {
    L?: any;
  }
}

// ============================================================================
// FIREBASE INITIALISIERUNG (VITE & VERCEL .env.local / ENVIRONMENT VARIABLES)
// ============================================================================
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};

const isFirebaseConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

let auth: Auth | null = null;
let db: Firestore | null = null;
let googleProvider: GoogleAuthProvider | null = null;

if (isFirebaseConfigured) {
  const firebaseApp = initializeApp(firebaseConfig);
  auth = getAuth(firebaseApp);
  db = getFirestore(firebaseApp);
  googleProvider = new GoogleAuthProvider();
  googleProvider.setCustomParameters({ prompt: 'select_account' });
}

// ============================================================================
// STATISCHER KATALOG: 87 RÖMISCHE SEHENSWÜRDIGKEITEN & MUSEEN IN DEUTSCHLAND
// ============================================================================
const wm = (file: string): string =>
  `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=640`;

const SITES: RomanSite[] = [
  // === MOSEL / SAAR (19) ===
  { id: 'porta-nigra-trier', name: 'Porta Nigra Trier', city: 'Trier', region: 'Mosel / Saar', category: 'Tor & Stadtmauer', lat: 49.7596, lng: 6.6441, isFree: false, priceEur: 10, xp: 220, website: 'https://www.trier-info.de/sehenswuerdigkeiten/porta-nigra', image: wm('1957_Volkswagen_Beetle,_export_model,_in_front_of_Porta_Nigra_in_Trier_2023-05-01.jpg'), imageCredit: 'Palauenc05, CC BY 4.0, via Wikimedia Commons', description: 'Monumentales römisches Stadttor aus Grausandstein (ca. 170–200 n. Chr.). UNESCO-Welterbe und Wahrzeichen von Augusta Treverorum.', descriptionEn: 'Monumental Roman city gate built from grey sandstone (c. 170–200 CE). UNESCO World Heritage site and landmark of Augusta Treverorum.' },
  { id: 'kaiserthermen-trier', name: 'Kaiserthermen Trier', city: 'Trier', region: 'Mosel / Saar', category: 'Thermen & Villa', lat: 49.7518, lng: 6.6462, isFree: false, priceEur: 8, xp: 180, website: 'https://www.trier-info.de/sehenswuerdigkeiten/kaiserthermen', image: wm('Kaiserthermen_Trier_01.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Spätantike Thermenanlage mit erhaltenen Apsiden und unterirdischen Bedienungsgängen (UNESCO).', descriptionEn: 'Late antique imperial bath complex with towering apses and accessible underground service tunnels (UNESCO World Heritage).' },
  { id: 'amphitheater-trier', name: 'Amphitheater Trier', city: 'Trier', region: 'Mosel / Saar', category: 'Amphitheater & Theater', lat: 49.7495, lng: 6.6542, isFree: false, priceEur: 8, xp: 180, website: 'https://www.trier-info.de/sehenswuerdigkeiten/amphitheater', image: wm('Amphitheater_Trier_2012.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Antike Arena für rund 18.000 Zuschauer mit begehbaren Kellergewölben am Petrisberg (UNESCO).', descriptionEn: 'Ancient arena once seating around 18,000 spectators with walk-in vaulted cellar chambers on the Petrisberg (UNESCO).' },
  { id: 'barbarathermen-trier', name: 'Barbarathermen Trier', city: 'Trier', region: 'Mosel / Saar', category: 'Thermen & Villa', lat: 49.7503, lng: 6.6305, isFree: true, priceEur: 0, xp: 150, website: 'https://www.zentrum-der-antike.de/', image: wm('Barbarathermen_Trier_2015.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 4.0)', description: 'Einst eine der größten römischen Badeanlagen nördlich der Alpen, heute über Besuchersteg frei zugänglich (UNESCO).', descriptionEn: 'Once one of the largest Roman bath complexes north of the Alps, now freely accessible via an elevated visitor walkway (UNESCO).' },
  { id: 'viehmarktthermen-trier', name: 'Viehmarktthermen Trier', city: 'Trier', region: 'Mosel / Saar', category: 'Thermen & Villa', lat: 49.7534, lng: 6.6378, isFree: false, priceEur: 5, xp: 140, website: 'https://www.zentrum-der-antike.de/', image: wm('Viehmarktthermen_Trier.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Unter einem modernen Glaskubus geschützte Ausgrabungen der ältesten öffentlichen Thermenanlage Triers.', descriptionEn: 'Excavated remains of Trier’s oldest public Roman baths, preserved beneath a modern glass pavilion.' },
  { id: 'roemerbruecke-trier', name: 'Römerbrücke Trier', city: 'Trier', region: 'Mosel / Saar', category: 'Wasserleitung & Brücke', lat: 49.7519, lng: 6.6271, isFree: true, priceEur: 0, xp: 140, website: 'https://www.trier-info.de/sehenswuerdigkeiten/roemerbruecke', image: wm('Roemerbruecke_Trier_2014.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 4.0)', description: 'Älteste erhaltene Brücke Deutschlands über die Mosel mit römischen Basaltpfeilern aus dem 2. Jh. n. Chr.', descriptionEn: 'Germany’s oldest standing bridge crossing the Moselle, resting on original 2nd-century CE Roman basalt piers.' },
  { id: 'konstantinbasilika-trier', name: 'Konstantinbasilika (Aula Palatina)', city: 'Trier', region: 'Mosel / Saar', category: 'Museum & Park', lat: 49.7535, lng: 6.6433, isFree: true, priceEur: 0, xp: 160, website: 'https://www.trier-info.de/sehenswuerdigkeiten/konstantin-basilika', image: wm('Trier_Konstantinbasilika_BW_2014-08-19_13-22-17.jpg'), imageCredit: 'Berthold Werner, CC BY-SA 3.0, via Wikimedia Commons', description: 'Monumentale spätantike Thronhalle Kaiser Konstantins aus römischem Ziegelmauerwerk (UNESCO).', descriptionEn: 'Monumental late antique brick throne hall commissioned by Emperor Constantine (UNESCO World Heritage).' },
  { id: 'rheinisches-landesmuseum-trier', name: 'Rheinisches Landesmuseum Trier', city: 'Trier', region: 'Mosel / Saar', category: 'Museum & Park', lat: 49.7523, lng: 6.6442, isFree: false, priceEur: 10, xp: 210, website: 'https://www.landesmuseum-trier.de/', image: wm('Neumagener_Weinschiff_RLM_Trier.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Eines der bedeutendsten archäologischen Museen Deutschlands mit dem Trierer Goldschatz, Neumagener Weinschiff und Mosaiken.', descriptionEn: 'One of Germany’s premier archaeological museums, showcasing the Trier Gold Hoard, the Neumagen Wine Ship, and Roman mosaics.' },
  { id: 'igeler-saeule', name: 'Igeler Säule', city: 'Igel', region: 'Mosel / Saar', category: 'Tor & Stadtmauer', lat: 49.7094, lng: 6.5494, isFree: true, priceEur: 0, xp: 155, website: 'https://www.trier-info.de/', image: wm('Igeler_Saeule_2014.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 4.0)', description: '23 Meter hohes römisches Pfeilergrabmal der Tuchhändlerfamilie Secundinii am Originalstandort (UNESCO-Welterbe).', descriptionEn: '23-meter-tall Roman funerary column of the Secundinii cloth-merchant family standing in its original location (UNESCO World Heritage).' },
  { id: 'villa-otrang-fliessem', name: 'Römische Villa Otrang', city: 'Fließem', region: 'Mosel / Saar', category: 'Thermen & Villa', lat: 50.0233, lng: 6.5358, isFree: false, priceEur: 4, xp: 145, website: 'https://www.eifel.info/', image: wm('Roemische_Villa_Otrang_Mosaik.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Eine der größten römischen Palastvillen der Eifel mit original erhaltenen geometrischen Fußbodenmosaiken.', descriptionEn: 'One of the largest Roman palace villas in the Eifel region, preserving original geometric floor mosaics.' },
  { id: 'roemische-villa-nennig', name: 'Römische Villa Nennig (Mosaik)', city: 'Perl-Nennig', region: 'Mosel / Saar', category: 'Thermen & Villa', lat: 49.5272, lng: 6.3842, isFree: false, priceEur: 4, xp: 165, website: 'https://www.saarland.de/', image: wm('Mosaik_Nennig.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Berühmt für das 160 m² große, hervorragend erhaltene Gladiatorenmosaik einer römischen Luxusvilla.', descriptionEn: 'Renowned for its superbly preserved 160 m² gladiator mosaic from a lavish Roman country villa.' },
  { id: 'roemervilla-borg', name: 'Archäologiepark Römische Villa Borg', city: 'Perl-Borg', region: 'Mosel / Saar', category: 'Thermen & Villa', lat: 49.4956, lng: 6.4694, isFree: false, priceEur: 9, xp: 185, website: 'https://www.villa-borg.de/', image: wm('Roemische_Villa_Borg_01.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Vollständig rekonstruierte römische Gutshofanlage mit funktionsfähigem Bad, Herrenhaus, Gärten und Taverne.', descriptionEn: 'Fully reconstructed Roman estate featuring a working bathhouse, manor house, period gardens, and Roman tavern.' },
  { id: 'roemermuseum-schwarzenacker', name: 'Römermuseum Schwarzenacker', city: 'Homburg', region: 'Mosel / Saar', category: 'Museum & Park', lat: 49.2869, lng: 7.3197, isFree: false, priceEur: 7, xp: 155, website: 'https://www.roemermuseum-schwarzenacker.de/', image: wm('Roemermuseum_Schwarzenacker_01.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Freilichtmuseum einer gallorömischen Etappenstadt (Vicus) mit Straßen, Kellern und Nachbauten.', descriptionEn: 'Open-air museum of a Gallo-Roman roadside town (vicus) with excavated streets, cellars, and reconstructed buildings.' },
  { id: 'kelteranlage-piesport', name: 'Römische Kelteranlage Piesport', city: 'Piesport', region: 'Mosel / Saar', category: 'Thermen & Villa', lat: 49.8858, lng: 6.9242, isFree: true, priceEur: 0, xp: 130, website: 'https://www.piesport.de/', image: wm('Roemische_Kelteranlage_Piesport.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Größte erhaltene römische Großkelteranlage nördlich der Alpen (4. Jh. n. Chr.) direkt an den Moselweinbergen.', descriptionEn: 'Largest surviving Roman wine-pressing facility north of the Alps (4th century CE), set beside the Moselle vineyards.' },
  { id: 'villa-urbana-longuich', name: 'Römische Villa Urbana Longuich', city: 'Longuich', region: 'Mosel / Saar', category: 'Thermen & Villa', lat: 49.8058, lng: 6.7658, isFree: true, priceEur: 0, xp: 125, website: 'https://www.longuich.de/', image: wm('Villa_Urbana_Longuich.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Teilrekonstruierter Badetrakt einer prachtvollen römischen Landvilla im Moseltal.', descriptionEn: 'Partially reconstructed bath wing of an opulent Roman country villa in the Moselle Valley.' },
  { id: 'villa-rustica-mehring', name: 'Römische Villa Rustica Mehring', city: 'Mehring', region: 'Mosel / Saar', category: 'Thermen & Villa', lat: 49.7972, lng: 6.8275, isFree: true, priceEur: 0, xp: 125, website: 'https://www.mehring-mosel.de/', image: wm('Roemische_Villa_Mehring.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Frei zugängliche Rekonstruktion eines stattlichen Mosel-Herrenhauses mit Säulenportikus.', descriptionEn: 'Freely accessible reconstruction of a grand Moselle Roman manor house with a colonnaded portico.' },
  { id: 'archaeologiepark-belginum', name: 'Archäologiepark Belginum', city: 'Morbach-Wederath', region: 'Mosel / Saar', category: 'Museum & Park', lat: 49.8589, lng: 7.1639, isFree: false, priceEur: 6, xp: 155, website: 'https://www.belginum.de/', image: wm('Belginum_Museum.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Museum und Freigelände eines keltisch-römischen Straßenknotenpunkts (Vicus) mit großem Gräberfeld im Hunsrück.', descriptionEn: 'Museum and archaeological park of a Celtic-Roman road settlement (vicus) with an extensive burial ground in the Hunsrück.' },
  { id: 'roemerbergwerk-meurin', name: 'Römerbergwerk Meurin', city: 'Kretz', region: 'Mosel / Saar', category: 'Museum & Park', lat: 50.3958, lng: 7.3653, isFree: false, priceEur: 8, xp: 165, website: 'https://www.vulkanpark.com/', image: wm('Roemerbergwerk_Meurin.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Größtes erhaltenes römisches Untertage-Tuffbergwerk nördlich der Alpen mit angrenzender Technikwelt.', descriptionEn: 'Largest surviving Roman underground volcanic tuff quarry north of the Alps, paired with an ancient engineering park.' },
  { id: 'roemermuseum-pachten', name: 'Römermuseum Pachten (Contiomagus)', city: 'Dillingen/Saar', region: 'Mosel / Saar', category: 'Museum & Park', lat: 49.3497, lng: 6.7267, isFree: false, priceEur: 4, xp: 140, website: 'https://www.dillingen-saar.de/', image: wm('Museum_Pachten.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Ausstellung zu den Funden aus dem gallorömischen Vicus Contiomagus, dem spätantiken Kastell und dem großen Gräberfeld.', descriptionEn: 'Exhibition featuring artifacts from the Gallo-Roman vicus Contiomagus, its late antique fort, and cemetery.' },

  // === RHEINLAND / NIEDERRHEIN (18) ===
  { id: 'roemermauer-dom-koeln', name: 'Römerturm & Römische Stadtmauer Köln', city: 'Köln', region: 'Rheinland / Niederrhein', category: 'Tor & Stadtmauer', lat: 50.9415, lng: 6.9472, isFree: true, priceEur: 0, xp: 125, website: 'https://www.stadt-koeln.de/', image: wm('Roemerturm_Koeln.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Prachtvoll verzierter Eckturm der Stadtmauer der Colonia Claudia Ara Agrippinensium sowie Mauerreste am Dom.', descriptionEn: 'Ornate mosaic-faced corner tower of Colonia Claudia Ara Agrippinensium’s city wall alongside Roman wall remains near the Cathedral.' },
  { id: 'rgm-ubiermonument-koeln', name: 'Römisch-Germanisches Museum Köln', city: 'Köln', region: 'Rheinland / Niederrhein', category: 'Museum & Park', lat: 50.9403, lng: 6.9585, isFree: false, priceEur: 9, xp: 190, website: 'https://museenkoeln.de/roemisch-germanisches-museum/', image: wm('Dionysosmosaik_Koeln.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Weltberühmte Sammlung römischer Gläser, Inschriften, des Poblicius-Grabmals und des Dionysosmosaiks (Interimsquartier beachten).', descriptionEn: 'World-renowned collection of Roman glassware, inscriptions, the Tomb of Poblicius, and the Dionysus Mosaic (check interim venue).' },
  { id: 'praetorium-koeln', name: 'Praetorium & Römische Kanalisation (MiQua)', city: 'Köln', region: 'Rheinland / Niederrhein', category: 'Museum & Park', lat: 50.9383, lng: 6.9592, isFree: false, priceEur: 6, xp: 175, website: 'https://miqua.lvr.de/', image: wm('Koeln_Praetorium.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Unterirdische archäologische Zone mit dem Statthalterpalast von Germania Inferior und begehbarem Abwasserkanal.', descriptionEn: 'Subterranean archaeological zone preserving the governor’s palace of Germania Inferior and a walk-in Roman vaulted sewer.' },
  { id: 'ubiermonument-koeln', name: 'Ubiermonument Köln', city: 'Köln', region: 'Rheinland / Niederrhein', category: 'Tor & Stadtmauer', lat: 50.9347, lng: 6.9608, isFree: false, priceEur: 4, xp: 135, website: 'https://museenkoeln.de/', image: wm('Ubiermonument_Koeln.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Ältester erhaltener Quaderbau Deutschlands (um 4/5 n. Chr.) als Hafenturm der frühen römischen Siedlung.', descriptionEn: 'Germany’s oldest surviving ashlar stone structure (c. 4/5 CE), originally built as a harbor tower for the early Roman settlement.' },
  { id: 'roemergrab-weiden-koeln', name: 'Römergrab Weiden', city: 'Köln-Weiden', region: 'Rheinland / Niederrhein', category: 'Thermen & Villa', lat: 50.9378, lng: 6.8358, isFree: false, priceEur: 4, xp: 145, website: 'https://www.roemergrab.de/', image: wm('Roemergrab_Koeln-Weiden.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Besonders gut erhaltene unterirdische Grabkammer (2. Jh. n. Chr.) mit Marmorbüsten, Sarkophag und Klinen.', descriptionEn: 'Exceptionally well-preserved subterranean 2nd-century CE Roman burial chamber with marble busts, sarcophagus, and stone couches.' },
  { id: 'lvr-landesmuseum-bonn', name: 'LVR-LandesMuseum Bonn (Römer-Abteilung)', city: 'Bonn', region: 'Rheinland / Niederrhein', category: 'Museum & Park', lat: 50.7317, lng: 7.0928, isFree: false, priceEur: 9, xp: 180, website: 'https://landesmuseum-bonn.lvr.de/', image: wm('Caeliusstein_Bonn.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Umfangreiche Ausstellung zur Provinz Germania Inferior, dem Bonner Legionslager (Bonna) und dem Grabstein des Marcus Caelius.', descriptionEn: 'Comprehensive exhibition on Germania Inferior, the Bonn legionary fortress (Bonna), and the cenotaph of Marcus Caelius.' },
  { id: 'apx-xanten', name: 'LVR-Archäologischer Park Xanten (APX) & RömerMuseum', city: 'Xanten', region: 'Rheinland / Niederrhein', category: 'Museum & Park', lat: 51.6675, lng: 6.4472, isFree: false, priceEur: 11, xp: 240, website: 'https://apx.lvr.de/', image: wm('APX_Amphitheater.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Deutschlands größtes archäologisches Freilichtmuseum auf dem Areal der Colonia Ulpia Traiana mit Amphitheater, Hafentempel und Thermen.', descriptionEn: 'Germany’s largest archaeological open-air park on the site of Colonia Ulpia Traiana, featuring a reconstructed amphitheatre, harbor temple, and baths.' },
  { id: 'roemermuseum-haltern', name: 'LWL-Römermuseum Haltern am See', city: 'Haltern am See', region: 'Rheinland / Niederrhein', category: 'Museum & Park', lat: 51.7475, lng: 7.1847, isFree: false, priceEur: 6, xp: 165, website: 'https://www.lwl-roemermuseum-haltern.de/', image: wm('Roemerbaustelle_Aliso_Haltern.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 4.0)', description: 'Zentralmuseum zu den augusteischen Militärlagern an der Lippe mit rekonstruierter Holz-Erde-Mauer (Römerbaustelle Aliso).', descriptionEn: 'Central museum dedicated to the Augustan military bases along the Lippe River, complete with a reconstructed timber-and-earth rampart (Aliso).' },
  { id: 'roemerkanal-eifel', name: 'Eifelwasserleitung & Aquäduktbrücke Vussem', city: 'Mechernich', region: 'Rheinland / Niederrhein', category: 'Wasserleitung & Brücke', lat: 50.5855, lng: 6.6525, isFree: true, priceEur: 0, xp: 150, website: 'https://www.roemerkanal.de/', image: wm('Aquaedukt_Vussem.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Teilrekonstruierte Aquäduktbrücke der fast 100 km langen römischen Fernwasserleitung nach Köln.', descriptionEn: 'Partially reconstructed aqueduct bridge along the nearly 100 km Roman water supply line that served Cologne.' },
  { id: 'gruener-puetz-nettersheim', name: 'Grüner Pütz – Römische Quellfassung', city: 'Nettersheim', region: 'Rheinland / Niederrhein', category: 'Wasserleitung & Brücke', lat: 50.5067, lng: 6.6056, isFree: true, priceEur: 0, xp: 135, website: 'https://www.roemerkanal.de/', image: wm('Gruener_Puetz_Nettersheim.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Ausgangspunkt der römischen Eifelwasserleitung mit begehbarer Brunnengalerie im Urfttal.', descriptionEn: 'Starting spring catchment of the Roman Eifel Aqueduct with an accessible stone spring gallery in the Urft Valley.' },
  { id: 'goerresburg-nettersheim', name: 'Matronenheiligtum Görresburg', city: 'Nettersheim', region: 'Rheinland / Niederrhein', category: 'Museum & Park', lat: 50.4953, lng: 6.6331, isFree: true, priceEur: 0, xp: 135, website: 'https://www.nettersheim.de/', image: wm('Matronenheiligtum_Goerresburg.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Römisch-germanischer Tempelbezirk für die Aufanischen Matronen mit Nachbildungen der Weihesteine im Freien.', descriptionEn: 'Romano-Germanic temple sanctuary dedicated to the Aufanian Matronae, featuring replica votive altars set in the open air.' },
  { id: 'roemervilla-ahrweiler', name: 'Museum Roemervilla am Silberberg', city: 'Bad Neuenahr-Ahrweiler', region: 'Rheinland / Niederrhein', category: 'Thermen & Villa', lat: 50.5467, lng: 7.0942, isFree: false, priceEur: 5, xp: 160, website: 'https://www.museum-roemervilla.de/', image: wm('Roemervilla_Ahrweiler.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Herausragend konserviertes römisches Herrenhaus mit originalen Wandmalereien und Fußbodenheizung unter einem Schutzbau.', descriptionEn: 'Remarkably preserved Roman manor house featuring original frescoes and underfloor hypocaust heating inside a protective museum.' },
  { id: 'kastell-boppard', name: 'Spätrömisches Kastell Boppard (Römermauer)', city: 'Boppard', region: 'Rheinland / Niederrhein', category: 'Kastell & Limes', lat: 50.2325, lng: 7.5906, isFree: true, priceEur: 0, xp: 145, website: 'https://www.boppard-tourismus.de/', image: wm('Roemerkastell_Boppard.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Am besten erhaltene spätantike Kastellmauer mit Rundtürmen am gesamten Mittelrhein (UNESCO-Kontext).', descriptionEn: 'Best-preserved late antique fortress wall with semicircular towers along the entire Middle Rhine.' },
  { id: 'roemerwelt-rheinbrohl', name: 'RömerWelt am Caput Limitis', city: 'Rheinbrohl', region: 'Rheinland / Niederrhein', category: 'Kastell & Limes', lat: 50.5050, lng: 7.3247, isFree: false, priceEur: 7, xp: 165, website: 'https://www.roemer-welt.de/', image: wm('RoemerWelt_Rheinbrohl.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Erlebnismuseum direkt am Beginn (Caput Limitis) des Obergermanisch-Raetischen Limes mit Backhaus und Kräutergarten.', descriptionEn: 'Interactive experience museum located right at the starting point (Caput Limitis) of the Upper Germanic-Raetian Limes.' },
  { id: 'kastell-niederbieber', name: 'Limes-Kastell Niederbieber', city: 'Neuwied', region: 'Rheinland / Niederrhein', category: 'Kastell & Limes', lat: 50.4569, lng: 7.4750, isFree: true, priceEur: 0, xp: 125, website: 'https://www.neuwied.de/', image: wm('Kastell_Niederbieber_Limes.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Frei zugängliches Kastellgelände mit Infostationen zu einem der letzten großen Limeslager vor dem Fall 259/260 n. Chr.', descriptionEn: 'Open-access fort site with interpretive stations documenting one of the last major Limes garrisons before its fall in 259/260 CE.' },
  { id: 'roemerthermen-zuelpich', name: 'Römerthermen Zülpich – Museum der Badekultur', city: 'Zülpich', region: 'Rheinland / Niederrhein', category: 'Thermen & Villa', lat: 50.6956, lng: 6.6525, isFree: false, priceEur: 6, xp: 165, website: 'https://www.roemerthermen-zuelpich.de/', image: wm('Roemerthermen_Zuelpich.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Zweitbest erhaltene römische Thermenanlage nördlich der Alpen (Tolbiacum) kombiniert mit einem modernen Museum.', descriptionEn: 'Second-best-preserved Roman bath complex north of the Alps (Tolbiacum), integrated into a modern museum of bathing culture.' },
  { id: 'kastell-gelduba-krefeld', name: 'Museum Burg Linn & Kastell Gelduba', city: 'Krefeld', region: 'Rheinland / Niederrhein', category: 'Museum & Park', lat: 51.3342, lng: 6.6383, isFree: false, priceEur: 6, xp: 155, website: 'https://www.museumburglinn.de/', image: wm('Burg_Linn_Krefeld.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Archäologisches Museum mit bedeutenden Funden aus dem Niedergermanischen Limeskastell Gelduba und dem Gräberfeld.', descriptionEn: 'Archaeological museum housing major finds from the Lower Germanic Limes fort of Gelduba and its adjacent cemetery.' },
  { id: 'roemerhalle-bad-kreuznach', name: 'Römerhalle Bad Kreuznach (Palastvilla)', city: 'Bad Kreuznach', region: 'Rheinland / Niederrhein', category: 'Thermen & Villa', lat: 49.8406, lng: 7.8528, isFree: false, priceEur: 5, xp: 165, website: 'https://www.bad-kreuznach.de/', image: wm('Roemerhalle_Bad_Kreuznach_Okeanosmosaik.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Museum auf den Fundamenten einer römischen Palastvilla mit dem berühmten Okeanos- und Gladiatorenmosaik.', descriptionEn: 'Museum built over a Roman palace villa, displaying the famous Oceanus and Gladiator floor mosaics.' },

  // === RHEIN-MAIN / TAUNUS (17) ===
  { id: 'roemisches-theater-mainz', name: 'Römisches Bühnentheater Mainz', city: 'Mainz', region: 'Rhein-Main / Taunus', category: 'Amphitheater & Theater', lat: 49.9945, lng: 8.2768, isFree: true, priceEur: 0, xp: 150, website: 'https://www.mainz.de/', image: wm('Roemisches_Theater_Mainz_2014.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Einst größtes römisches Bühnentheater nördlich der Alpen (ca. 10.000 Plätze) in Mogontiacum.', descriptionEn: 'Once the largest Roman stage theatre north of the Alps (approx. 10,000 seats) in ancient Mogontiacum.' },
  { id: 'isis-mater-magna-mainz', name: 'Heiligtum der Isis und Mater Magna', city: 'Mainz', region: 'Rhein-Main / Taunus', category: 'Museum & Park', lat: 50.0017, lng: 8.2690, isFree: true, priceEur: 0, xp: 155, website: 'https://www.roemisches-mainz.de/', image: '', imageCredit: '', description: 'Atmosphärisch inszenierte Tempelanlage (1. Jh. n. Chr.) unter der Römerpassage mit originalen Fluchtäfelchen.', descriptionEn: 'Atmospherically staged 1st-century CE sanctuary beneath the Römerpassage, displaying original Roman curse tablets.' },
  { id: 'antike-schiffahrt-mainz', name: 'Museum für Antike Schiffahrt (LEIZA)', city: 'Mainz', region: 'Rhein-Main / Taunus', category: 'Museum & Park', lat: 49.9939, lng: 8.2797, isFree: false, priceEur: 6, xp: 185, website: 'https://www.leiza.de/', image: '', imageCredit: '', description: 'Originalfunde und maßstabsgetreue Nachbauten spätantiker römischer Militärschiffe der Rheinflotte (Classis Germanica).', descriptionEn: 'Original wrecks and full-scale reconstructions of late Roman patrol warships from the Rhine fleet (Classis Germanica).' },
  { id: 'landesmuseum-mainz-steinhalle', name: 'Landesmuseum Mainz (Römische Steinhalle)', city: 'Mainz', region: 'Rhein-Main / Taunus', category: 'Museum & Park', lat: 50.0033, lng: 8.2672, isFree: false, priceEur: 6, xp: 175, website: 'https://www.landesmuseum-mainz.de/', image: '', imageCredit: '', description: 'Beherbergt die Große Mainzer Jupitersäule, den Dativius-Victor-Bogen und zahlreiche Legionärsgrabsteine.', descriptionEn: 'Houses the Great Mainz Jupiter Column, the Arch of Dativius Victor, and an extensive gallery of legionary tombstones.' },
  { id: 'drususstein-mainz', name: 'Drususstein (Zitadelle Mainz)', city: 'Mainz', region: 'Rhein-Main / Taunus', category: 'Tor & Stadtmauer', lat: 49.9936, lng: 8.2739, isFree: true, priceEur: 0, xp: 130, website: 'https://www.mainz.de/', image: '', imageCredit: '', description: 'Römisches Ehrenmal (Kenotaph) aus dem Jahr 9 v. Chr. für den Feldherrn Drusus auf dem Gelände der Zitadelle.', descriptionEn: 'Roman cenotaph erected in 9 BCE in honor of the Roman general Drusus, standing inside the Mainz Citadel.' },
  { id: 'roemersteine-mainz', name: 'Römersteine (Aquädukt Mainz)', city: 'Mainz-Zahlbach', region: 'Rhein-Main / Taunus', category: 'Wasserleitung & Brücke', lat: 49.9881, lng: 8.2503, isFree: true, priceEur: 0, xp: 130, website: 'https://www.mainz.de/', image: '', imageCredit: '', description: 'Mächtige Pfeilerreste der 9 km langen römischen Wasserleitung zum Legionslager auf dem Kästrich.', descriptionEn: 'Massive masonry pier remains of the 9 km Roman aqueduct that supplied the legionary fortress on the Kästrich hill.' },
  { id: 'kastell-saalburg', name: 'Römerkastell Saalburg (Archäologischer Park)', city: 'Bad Homburg v. d. Höhe', region: 'Rhein-Main / Taunus', category: 'Kastell & Limes', lat: 50.2736, lng: 8.5678, isFree: false, priceEur: 8, xp: 220, website: 'https://www.saalburgmuseum.de/', image: wm('Saalburg_Porta_Praetoria.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Weltweit einziges vollständig wiederaufgebautes römisches Kohortenkastell am UNESCO-Welterbe Limes.', descriptionEn: 'The world’s only completely reconstructed Roman cohort fort along the UNESCO World Heritage Limes frontier.' },
  { id: 'kastell-zugmantel', name: 'Kastell Zugmantel & Limes-Wachtturm', city: 'Taunusstein', region: 'Rhein-Main / Taunus', category: 'Kastell & Limes', lat: 50.1753, lng: 8.2108, isFree: true, priceEur: 0, xp: 130, website: 'https://www.taunusstein.de/', image: '', imageCredit: '', description: 'Gut erkennbares Wall-Graben-Gelände und rekonstruierter Limes-Wachtturm am Taunus-Wanderweg.', descriptionEn: 'Clearly visible earthwork ramparts and a reconstructed Limes watchtower along the Taunus forest trail.' },
  { id: 'limeskastell-pohl', name: 'Limeskastell Pohl', city: 'Pohl', region: 'Rhein-Main / Taunus', category: 'Kastell & Limes', lat: 50.2519, lng: 7.8689, isFree: false, priceEur: 6, xp: 165, website: 'https://www.limeskastell-pohl.de/', image: '', imageCredit: '', description: 'Authentischer 1:1-Nachbau eines römischen Holz-Erde-Kleinkastells mit Wachtturm und Palisade im Taunus.', descriptionEn: 'Authentic 1:1 reconstruction of a Roman timber-and-earth fortlet with watchtower and palisade in the Taunus hills.' },
  { id: 'archaeologisches-museum-frankfurt', name: 'Archäologisches Museum Frankfurt (Nida)', city: 'Frankfurt am Main', region: 'Rhein-Main / Taunus', category: 'Museum & Park', lat: 50.1097, lng: 8.6783, isFree: false, priceEur: 7, xp: 170, website: 'https://www.archaeologisches-museum-frankfurt.de/', image: '', imageCredit: '', description: 'Umfangreiche Präsentation der römischen Stadt Nida (Heddernheim) inklusive berühmter Mithras-Reliefs.', descriptionEn: 'Extensive exhibition on the Roman city of Nida (Heddernheim), including renowned Mithraic stone reliefs.' },
  { id: 'archaeologischer-garten-nida', name: 'Römische Töpferöfen & Park Nida', city: 'Frankfurt-Heddernheim', region: 'Rhein-Main / Taunus', category: 'Museum & Park', lat: 50.1558, lng: 8.6367, isFree: true, priceEur: 0, xp: 120, website: 'https://www.archaeologisches-museum-frankfurt.de/', image: '', imageCredit: '', description: 'Frei zugängliche Spuren und Infopunkte im Bereich der ehemaligen Civitas-Hauptstadt Nida.', descriptionEn: 'Open-access archaeological park and info points marking the former Roman civitas capital of Nida.' },
  { id: 'heidenmauer-wiesbaden', name: 'Heidenmauer & Römertor Wiesbaden', city: 'Wiesbaden', region: 'Rhein-Main / Taunus', category: 'Tor & Stadtmauer', lat: 50.0853, lng: 8.2422, isFree: true, priceEur: 0, xp: 125, website: 'https://www.wiesbaden.de/', image: '', imageCredit: '', description: 'Spätantike römische Wehrmauer von Aquae Mattiacorum mit angeschlossenem römischem Freilichtmuseum.', descriptionEn: 'Late antique defensive wall of Roman Aquae Mattiacorum paired with an adjacent open-air stone monument gallery.' },
  { id: 'roemermuseum-osterburken', name: 'Römermuseum Osterburken', city: 'Osterburken', region: 'Rhein-Main / Taunus', category: 'Kastell & Limes', lat: 49.4292, lng: 9.4258, isFree: false, priceEur: 5, xp: 165, website: 'https://www.roemermuseum-osterburken.de/', image: '', imageCredit: '', description: 'Bedeutendes Limesmuseum mit dem größten erhaltenen Benefiziarier-Weihebezirk (Straßenpolizei) des Römischen Reiches.', descriptionEn: 'Major Limes museum preserving the largest known Roman beneficiarii (highway-police) votive sanctuary in the Empire.' },
  { id: 'museum-pfalz-speyer', name: 'Historisches Museum der Pfalz – Römerabteilung', city: 'Speyer', region: 'Rhein-Main / Taunus', category: 'Museum & Park', lat: 49.3156, lng: 8.4425, isFree: false, priceEur: 9, xp: 175, website: 'https://museum.speyer.de/', image: '', imageCredit: '', description: 'Zeigt u. a. den ältesten noch flüssigen Traubenwein der Welt (Römerwein von Speyer, ca. 325 n. Chr.).', descriptionEn: 'Showcases Roman Palatinate treasures, including the world’s oldest still-liquid bottle of wine (Speyer wine bottle, c. 325 CE).' },
  { id: 'roemerhaus-walheim', name: 'Römerhaus Walheim', city: 'Walheim', region: 'Rhein-Main / Taunus', category: 'Museum & Park', lat: 49.0136, lng: 9.1536, isFree: false, priceEur: 4, xp: 140, website: 'https://www.roemerhaus-walheim.de/', image: '', imageCredit: '', description: 'Modernes Schutzgebäude über einem originalen römischen Händlerhaus am Neckar-Odenwald-Limes.', descriptionEn: 'Modern museum shelter built directly over an original Roman merchant house along the Neckar-Odenwald Limes.' },
  { id: 'pompejanum-aschaffenburg', name: 'Pompejanum Aschaffenburg (Römischer Villen-Nachbau)', city: 'Aschaffenburg', region: 'Rhein-Main / Taunus', category: 'Thermen & Villa', lat: 49.9781, lng: 9.1394, isFree: false, priceEur: 5, xp: 150, website: 'https://www.schloesser.bayern.de/', image: '', imageCredit: '', description: 'König Ludwigs I. idealgetreuer Nachbau eines pompejanischen Wohnhauses (kein Originalbefund) mit originalen römischen Kunstwerken.', descriptionEn: 'King Ludwig I’s 19th-century reconstruction of a Pompeian townhouse (non-original site) displaying authentic Roman artifacts.' },
  { id: 'roemermuseum-obernburg', name: 'Römermuseum Obernburg', city: 'Obernburg am Main', region: 'Rhein-Main / Taunus', category: 'Kastell & Limes', lat: 49.8408, lng: 9.1450, isFree: false, priceEur: 4, xp: 145, website: 'https://www.roemermuseum-obernburg.de/', image: '', imageCredit: '', description: 'Ausstellung zu den Funden aus dem Main-Limeskastell Nemaninga und der bedeutenden Benefiziarier-Station.', descriptionEn: 'Exhibition presenting finds from the Main Limes fort of Nemaninga and its notable beneficiarii road station.' },

  // === LIMES / SÜDDEUTSCHLAND (20) ===
  { id: 'roemisches-museum-aalen', name: 'Limesmuseum & Reiterkastell Aalen', city: 'Aalen', region: 'Limes / Süddeutschland', category: 'Kastell & Limes', lat: 48.8375, lng: 10.0933, isFree: false, priceEur: 7, xp: 195, website: 'https://www.limesmuseum.de/', image: '', imageCredit: '', description: 'Größtes Römermuseum am UNESCO-Welterbe Limes direkt auf dem Areal des größten Reiterkastells nördlich der Alpen.', descriptionEn: 'Largest Roman museum along the UNESCO Limes, situated on the grounds of the largest cavalry fort north of the Alps.' },
  { id: 'villa-rustica-hechingen', name: 'Römisches Freilichtmuseum Villa Rustica', city: 'Hechingen-Stein', region: 'Limes / Süddeutschland', category: 'Thermen & Villa', lat: 48.3742, lng: 8.9389, isFree: false, priceEur: 7, xp: 175, website: 'https://www.roemischesfreilichtmuseum.de/', image: '', imageCredit: '', description: 'Weitläufiger, teilrekonstruierter römischer Gutshof mit Herrenhaus, Tempelbezirk und Mühle auf der Schwäbischen Alb.', descriptionEn: 'Expansive partially reconstructed Roman country estate with manor house, temple precinct, and mill in the Swabian Jura.' },
  { id: 'limeseum-ruffenhofen', name: 'LIMESEUM & Römerpark Ruffenhofen', city: 'Wittelshofen', region: 'Limes / Süddeutschland', category: 'Kastell & Limes', lat: 49.0447, lng: 10.4836, isFree: false, priceEur: 6, xp: 170, website: 'https://limeseum.de/', image: '', imageCredit: '', description: 'Preisgekröntes Rundmuseum und bepflanzter Archäologiepark über einem komplett unüberbauten Limeskastell.', descriptionEn: 'Award-winning circular museum and landscaped archaeological park overlooking a completely unbuilt Limes fort.' },
  { id: 'thermen-biriciana-weissenburg', name: 'Römische Thermen & RömerMuseum Weißenburg', city: 'Weißenburg i. Bay.', region: 'Limes / Süddeutschland', category: 'Thermen & Villa', lat: 49.0322, lng: 10.9619, isFree: false, priceEur: 6, xp: 185, website: 'https://www.weissenburg.de/', image: '', imageCredit: '', description: 'Große ausgegrabene Kastellthermen, rekonstruiertes Nordtor von Biriciana sowie der berühmte Weißenburger Bronzeschatz.', descriptionEn: 'Large excavated fort baths, reconstructed north gate of Biriciana, and the famous Weißenburg Roman bronze hoard.' },
  { id: 'badruinen-baden-baden', name: 'Römische Badruinen (Aquae)', city: 'Baden-Baden', region: 'Limes / Süddeutschland', category: 'Thermen & Villa', lat: 48.7631, lng: 8.2419, isFree: false, priceEur: 5, xp: 155, website: 'https://www.baden-baden.com/', image: '', imageCredit: '', description: 'Unterirdische Überreste der antiken Soldaten- und Kaiserthermen direkt unter dem Römerplatz.', descriptionEn: 'Subterranean remains of the ancient Roman military and imperial thermal baths directly beneath Römerplatz.' },
  { id: 'roemisches-museum-augsburg', name: 'Römisches Museum / Zeughaus Augsburg', city: 'Augsburg', region: 'Limes / Süddeutschland', category: 'Museum & Park', lat: 48.3665, lng: 10.8962, isFree: false, priceEur: 6, xp: 170, website: 'https://kunstsammlungen-museen.augsburg.de/', image: '', imageCredit: '', description: 'Zeugnisse der Provinzhauptstadt Raetiens (Augusta Vindelicum), darunter der berühmte vergoldete Pferdekopf.', descriptionEn: 'Artifacts from the Raetian provincial capital of Augusta Vindelicum, including its famous gilded bronze horse head.' },
  { id: 'apc-kempten', name: 'Archäologischer Park Cambodunum (APC)', city: 'Kempten', region: 'Limes / Süddeutschland', category: 'Museum & Park', lat: 47.7285, lng: 10.3248, isFree: false, priceEur: 6, xp: 180, website: 'https://www.apc-kempten.de/', image: '', imageCredit: '', description: 'Freilichtareal einer der ältesten römischen Städte Deutschlands mit rekonstruiertem Gallo-römischem Tempelbezirk und Thermen.', descriptionEn: 'Open-air archaeological park of one of Germany’s oldest Roman cities, featuring a reconstructed Gallo-Roman temple precinct and baths.' },
  { id: 'lobdengau-museum-ladenburg', name: 'Lobdengau-Museum & Villa Rustica Ladenburg', city: 'Ladenburg', region: 'Limes / Süddeutschland', category: 'Museum & Park', lat: 49.4719, lng: 8.6094, isFree: false, priceEur: 5, xp: 155, website: 'https://www.lobdengau-museum.de/', image: '', imageCredit: '', description: 'Funde der römischen Civitas-Hauptstadt Lopodunum inklusive der gewaltigen Marktbasilika und Jupitergigantensäule.', descriptionEn: 'Finds from the Roman civitas capital Lopodunum, highlighting its monumental market basilica and Jupiter Giant Column.' },
  { id: 'dominikanermuseum-rottweil', name: 'Dominikanermuseum Rottweil (Arae Flaviae)', city: 'Rottweil', region: 'Limes / Süddeutschland', category: 'Museum & Park', lat: 48.1678, lng: 8.6275, isFree: false, priceEur: 5, xp: 165, website: 'https://www.dominikanermuseum.de/', image: '', imageCredit: '', description: 'Präsentiert das berühmte Orpheus-Mosaik und die Geschichte des einzigen römischen Municipiums in Baden-Württemberg.', descriptionEn: 'Exhibits the celebrated Orpheus Mosaic and tells the story of Arae Flaviae, the only Roman municipium in Baden-Württemberg.' },
  { id: 'roemermuseum-gueglingen', name: 'Römermuseum Güglingen (Mithräum)', city: 'Güglingen', region: 'Limes / Süddeutschland', category: 'Museum & Park', lat: 49.0672, lng: 9.0006, isFree: false, priceEur: 5, xp: 150, website: 'https://www.roemermuseum-gueglingen.de/', image: '', imageCredit: '', description: 'Modernes Museum rund um den römischen Vicus im Zabergäu und zwei archäologisch erforschte Mithras-Heiligtümer.', descriptionEn: 'Modern museum exploring the Roman settlement of the Zabergäu valley and two excavated Mithraic sanctuaries.' },
  { id: 'limespark-rainau-buch', name: 'Limespark & Kastellbad Rainau-Buch', city: 'Rainau', region: 'Limes / Süddeutschland', category: 'Kastell & Limes', lat: 48.9056, lng: 10.1453, isFree: true, priceEur: 0, xp: 145, website: 'https://www.rainau.de/', image: '', imageCredit: '', description: 'Frei zugängliches Limestor Dalkingen, rekonstruierter Wachtturm und gut konserviertes Kastellbad.', descriptionEn: 'Freely accessible Limes Gate at Dalkingen, reconstructed watchtower, and well-preserved Roman fort bathhouse.' },
  { id: 'roemerbad-badenweiler', name: 'Römische Badruine Badenweiler', city: 'Badenweiler', region: 'Limes / Süddeutschland', category: 'Thermen & Villa', lat: 47.8017, lng: 7.6714, isFree: false, priceEur: 5, xp: 160, website: 'https://www.badenweiler.de/', image: '', imageCredit: '', description: 'Eine der eindrucksvollsten und am besten erhaltenen römischen Thermalbadruinen nördlich der Alpen unter einem Glasdach.', descriptionEn: 'One of the most impressive and best-preserved Roman thermal bath ruins north of the Alps, sheltered beneath a glass roof.' },
  { id: 'roemermuseum-mengen', name: 'Römermuseum Mengen-Ennetach', city: 'Mengen', region: 'Limes / Süddeutschland', category: 'Museum & Park', lat: 48.0519, lng: 9.3189, isFree: false, priceEur: 4, xp: 135, website: 'https://www.mengen.de/', image: '', imageCredit: '', description: 'Museum und Rundweg zum frühen römischen Donaukastell und dem zugehörigen Lagerdorf.', descriptionEn: 'Museum and walking trail interpreting the early Roman Danube fort and its adjacent civilian vicus.' },
  { id: 'roemerpark-koengen', name: 'Römerpark & Museum Köngen (Grinario)', city: 'Köngen', region: 'Limes / Süddeutschland', category: 'Kastell & Limes', lat: 48.6819, lng: 9.3653, isFree: false, priceEur: 4, xp: 145, website: 'https://www.koengen.de/', image: '', imageCredit: '', description: 'Teilrekonstruierter Eckturm des Neckar-Limeskastells Grinario samt Lapidarium und Museum.', descriptionEn: 'Partially reconstructed corner tower of the Neckar Limes fort of Grinario, complete with lapidarium and museum.' },
  { id: 'roemerkeller-oberriexingen', name: 'Römerkeller-Museum Oberriexingen', city: 'Oberriexingen', region: 'Limes / Süddeutschland', category: 'Thermen & Villa', lat: 48.9256, lng: 9.0281, isFree: false, priceEur: 4, xp: 130, website: 'https://www.oberriexingen.de/', image: '', imageCredit: '', description: 'Original erhaltener, begehbarer Vorratskeller eines römischen Gutshofs mit kleinem Museum.', descriptionEn: 'Original walk-in stone storage cellar of a Roman country estate accompanied by a compact archaeological museum.' },
  { id: 'ostkastell-welzheim', name: 'Archäologischer Park Ostkastell Welzheim', city: 'Welzheim', region: 'Limes / Süddeutschland', category: 'Kastell & Limes', lat: 48.8742, lng: 9.6447, isFree: true, priceEur: 0, xp: 140, website: 'https://www.welzheim.de/', image: '', imageCredit: '', description: 'Rekonstruiertes Westtor und Parkanlage am Obergermanischen Limes mit berühmten Brunnenfunden.', descriptionEn: 'Reconstructed west gate and archaeological park on the Upper Germanic Limes, famed for its well-shaft finds.' },
  { id: 'roemermuseum-remchingen', name: 'Römermuseum Remchingen (Villa Rustica)', city: 'Remchingen', region: 'Limes / Süddeutschland', category: 'Thermen & Villa', lat: 48.9486, lng: 8.5781, isFree: false, priceEur: 4, xp: 135, website: 'https://www.roemermuseum-remchingen.de/', image: '', imageCredit: '', description: 'Ausgegrabene Grundmauern eines römischen Gutshofs im Pfinztal mit lokalem Museum.', descriptionEn: 'Excavated foundation walls of a Roman villa rustica in the Pfinz Valley with an on-site local museum.' },
  { id: 'kastell-pfuenz', name: 'Römerkastell Vetoniana (Pfünz)', city: 'Walting-Pfünz', region: 'Limes / Süddeutschland', category: 'Kastell & Limes', lat: 48.8856, lng: 11.2708, isFree: true, priceEur: 0, xp: 150, website: 'https://www.naturpark-altmuehltal.de/', image: '', imageCredit: '', description: 'Eindrucksvoll auf einem Bergsporn im Altmühltal gelegenes Limeskastell mit rekonstruiertem Nordtor, Mauer und Eckturm.', descriptionEn: 'Limes fort perched on a hill spur in the Altmühl Valley with reconstructed north gate, wall, and corner tower.' },
  { id: 'kastell-sablonetum-ellingen', name: 'Kastell Sablonetum (Ellingen)', city: 'Ellingen', region: 'Limes / Süddeutschland', category: 'Kastell & Limes', lat: 49.0692, lng: 10.9739, isFree: true, priceEur: 0, xp: 140, website: 'https://www.ellingen.de/', image: '', imageCredit: '', description: 'Teilrekonstruierte Nordmauer und Südtor eines Numeruskastells am Raetischen Limes.', descriptionEn: 'Partially reconstructed north wall and south gate of a Roman numerus fort on the Raetian Limes.' },
  { id: 'limesturm-burgsalach', name: 'Limesturm & Centenarium Burgsalach', city: 'Burgsalach', region: 'Limes / Süddeutschland', category: 'Kastell & Limes', lat: 49.0358, lng: 11.1061, isFree: true, priceEur: 0, xp: 135, website: 'https://www.burgsalach.de/', image: '', imageCredit: '', description: 'Rekonstruierter Limes-Wachtturm und gut konserviertes römisches Steinkastellchen (Burgus) am Raetischen Limes.', descriptionEn: 'Reconstructed Limes watchtower and well-preserved Roman stone fortlet (burgus) along the Raetian Limes.' },

  // === NORDDEUTSCHLAND / DONAU (13) ===
  { id: 'kalkriese-varusschlacht', name: 'Museum & Park Kalkriese (Varusschlacht)', city: 'Bramsche', region: 'Norddeutschland / Donau', category: 'Museum & Park', lat: 52.4063, lng: 8.1304, isFree: false, priceEur: 11, xp: 225, website: 'https://www.kalkriese-varusschlacht.de/', image: '', imageCredit: '', description: 'Archäologischer Park und Museum zum Schauplatz der Varusschlacht (9 n. Chr.) mit der berühmten römischen Gesichtsmaske.', descriptionEn: 'Archaeological park and museum at the site of the Battle of the Teutoburg Forest (9 CE), home to the iconic Roman cavalry face mask.' },
  { id: 'porta-praetoria-regensburg', name: 'Porta Praetoria Regensburg', city: 'Regensburg', region: 'Norddeutschland / Donau', category: 'Tor & Stadtmauer', lat: 49.0205, lng: 12.0987, isFree: true, priceEur: 0, xp: 155, website: 'https://tourismus.regensburg.de/', image: '', imageCredit: '', description: 'Monumentales Nordtor des Legionslagers Castra Regina an der Donau (179 n. Chr., UNESCO-Welterbe).', descriptionEn: 'Monumental north gate of the legionary fortress Castra Regina on the Danube (179 CE, UNESCO World Heritage).' },
  { id: 'historisches-museum-regensburg', name: 'Historisches Museum Regensburg (Römerabteilung)', city: 'Regensburg', region: 'Norddeutschland / Donau', category: 'Museum & Park', lat: 49.0189, lng: 12.1025, isFree: false, priceEur: 6, xp: 170, website: 'https://www.regensburg.de/kultur', image: '', imageCredit: '', description: 'Beherbergt die Gründungsinschrift des Legionslagers Castra Regina (179 n. Chr.) und das größte Lapidarium Bayerns.', descriptionEn: 'Houses the original 179 CE foundation inscription of Castra Regina and the largest Roman stone lapidarium in Bavaria.' },
  { id: 'kastell-boiotro-passau', name: 'Römermuseum Kastell Boiotro', city: 'Passau', region: 'Norddeutschland / Donau', category: 'Kastell & Limes', lat: 48.5711, lng: 13.4561, isFree: false, priceEur: 4, xp: 155, website: 'https://www.boiotro.de/', image: '', imageCredit: '', description: 'Spätantikes Donaukastell in der Passauer Innstadt (UNESCO-Donaulimes) mit originalen Festungsmauern.', descriptionEn: 'Late antique Danube fort in Passau’s Innstadt district (UNESCO Danube Limes) with preserved defensive walls.' },
  { id: 'gaeubodenmuseum-straubing', name: 'Gäubodenmuseum Straubing (Römerschatz)', city: 'Straubing', region: 'Norddeutschland / Donau', category: 'Museum & Park', lat: 48.8825, lng: 12.5728, isFree: false, priceEur: 6, xp: 195, website: 'https://www.gaeubodenmuseum.de/', image: '', imageCredit: '', description: 'Weltruhm durch den Straubinger Römerschatz mit vergoldeten Paraderüstungen, Gesichtshelmen und Pferdestirnschützern.', descriptionEn: 'World-famous for the Straubing Roman Treasure, featuring gilded parade armor, face-mask helmets, and ornate horse chamfrons.' },
  { id: 'museum-quintana-kuenzing', name: 'Museum Quintana & Kastell Künzing', city: 'Künzing', region: 'Norddeutschland / Donau', category: 'Kastell & Limes', lat: 48.6708, lng: 13.0772, isFree: false, priceEur: 5, xp: 160, website: 'https://www.museum-quintana.de/', image: '', imageCredit: '', description: 'Museum zum römischen Kastell Quintana am Donaulimes mit einzigartigem Holz-Amphitheater-Befund.', descriptionEn: 'Museum dedicated to the Danube Limes fort of Quintana and its rare archaeological evidence of a timber amphitheatre.' },
  { id: 'kastell-abusina-eining', name: 'Kastell Abusina (Eining)', city: 'Neustadt a. d. Donau', region: 'Norddeutschland / Donau', category: 'Kastell & Limes', lat: 48.8525, lng: 11.7736, isFree: true, priceEur: 0, xp: 155, website: 'https://www.abusina.com/', image: '', imageCredit: '', description: 'Komplett freigelegtes, begehbares UNESCO-Donaukastell mit deutlich sichtbarem Grundriss, Toren und Kleinkastell.', descriptionEn: 'Fully excavated, walk-in UNESCO Danube Limes fort displaying clear stone ground plans, gateways, and a late Roman fortlet.' },
  { id: 'kelten-roemer-museum-manching', name: 'Kelten-Römer-Museum Manching', city: 'Manching', region: 'Norddeutschland / Donau', category: 'Museum & Park', lat: 48.7189, lng: 11.4969, isFree: false, priceEur: 7, xp: 185, website: 'https://www.museum-manching.de/', image: '', imageCredit: '', description: 'Präsentiert u. a. zwei hervorragend erhaltene römische Militärschiffe aus dem Kastell Oberstimm an der Donau.', descriptionEn: 'Showcases two remarkably preserved Roman military river patrol boats recovered from the Danube fort at Oberstimm.' },
  { id: 'archaeologische-staatssammlung-muenchen', name: 'Archäologische Staatssammlung München (Römer)', city: 'München', region: 'Norddeutschland / Donau', category: 'Museum & Park', lat: 48.1444, lng: 11.5914, isFree: false, priceEur: 7, xp: 180, website: 'https://www.archaeologie.bayern/', image: '', imageCredit: '', description: 'Zentralmuseum Bayerns mit umfassender Dauerausstellung zur römischen Provinz Raetia und ihren Kastellen.', descriptionEn: 'Bavaria’s central archaeological museum featuring a comprehensive permanent gallery on the Roman province of Raetia.' },
  { id: 'roemerlager-hedemuenden', name: 'Römerlager Hedemünden', city: 'Hann. Münden', region: 'Norddeutschland / Donau', category: 'Kastell & Limes', lat: 51.3911, lng: 9.7564, isFree: true, priceEur: 0, xp: 140, website: 'https://www.hann.muenden.de/', image: '', imageCredit: '', description: 'Archäologischer Rundweg über das bislang nördlichste bekannte augusteische Römerlager an der Werra (Drusus-Feldzüge).', descriptionEn: 'Archaeological walking loop across the northernmost known Augustan Roman supply camp on the Werra River (Drusus campaigns).' },
  { id: 'harzhorn-schlachtfeld', name: 'Harzhorn – Römisches Schlachtfeld & Infozentrum', city: 'Kalefeld', region: 'Norddeutschland / Donau', category: 'Museum & Park', lat: 51.8325, lng: 10.1097, isFree: true, priceEur: 0, xp: 165, website: 'https://www.roemerschlachtamharzhorn.de/', image: '', imageCredit: '', description: 'Sensationsfund eines spätkaiserzeitlichen Gefechts (um 235 n. Chr.) zwischen römischen Legionen und Germanen mit Themenweg.', descriptionEn: 'Remarkable 3rd-century CE battlefield (c. 235 CE) where Roman legions clashed with Germanic warriors, explored via a themed trail.' },
  { id: 'roemisches-museum-bad-goegging', name: 'Römisches Museum für Kur- und Badewesen', city: 'Bad Gögging', region: 'Norddeutschland / Donau', category: 'Thermen & Villa', lat: 48.8211, lng: 11.7850, isFree: false, priceEur: 4, xp: 145, website: 'https://www.bad-goegging.de/', image: '', imageCredit: '', description: 'Originale Befunde der römischen Schwefelthermen in der Kirche St. Andreas und Ausstellung zur antiken Badekultur.', descriptionEn: 'Original remains of Roman sulfur baths preserved inside St. Andreas Church with an exhibition on ancient spa culture.' },
  { id: 'roemermuseum-bedaium-seebruck', name: 'Römermuseum Bedaium', city: 'Seebruck (Chiemsee)', region: 'Norddeutschland / Donau', category: 'Museum & Park', lat: 47.9344, lng: 12.4814, isFree: false, priceEur: 4, xp: 145, website: 'https://www.roemermuseum-seebruck.de/', image: '', imageCredit: '', description: 'Präsentiert den römischen Straßenknotenpunkt Bedaium an der Verbindung Salzburg–Augsburg samt spätantikem Kastell.', descriptionEn: 'Presents the Roman road settlement of Bedaium along the Salzburg–Augsburg route alongside its late antique fort.' }
];

const ROMAN_RANKS: RomanRank[] = [
  { level: 1, title: 'Fußsoldat', titleEn: 'Foot Soldier', latin: 'Miles Gregarius', minXp: 0, icon: '🛡️', desc: 'Dein Dienst an den Grenzen Germaniens beginnt.', descEn: 'Your service along the borders of Germania begins.' },
  { level: 2, title: 'Optio', titleEn: 'Optio', latin: 'Optio', minXp: 250, icon: '⚔️', desc: 'Stellvertreter des Centurio – erste Stätten erkundet.', descEn: 'Deputy to the Centurion — first Roman sites explored.' },
  { level: 3, title: 'Centurio', titleEn: 'Centurion', latin: 'Centurio', minXp: 600, icon: '🦅', desc: 'Befehlshaber einer Hundertschaft am Limes.', descEn: 'Commander of a century guarding the Limes frontier.' },
  { level: 4, title: 'Militärtribun', titleEn: 'Military Tribune', latin: 'Tribunus Militum', minXp: 1100, icon: '🏛️', desc: 'Stabsoffizier einer römischen Legion.', descEn: 'Senior staff officer of a Roman legion.' },
  { level: 5, title: 'Quästor', titleEn: 'Quaestor', latin: 'Quaestor', minXp: 1750, icon: '📜', desc: 'Eintritt in den römischen Senat und Cursus Honorum.', descEn: 'Entry into the Roman Senate and the Cursus Honorum.' },
  { level: 6, title: 'Ädil', titleEn: 'Aedile', latin: 'Aedilis', minXp: 2550, icon: '🏟️', desc: 'Hüter der Thermen, Tempel und öffentlichen Spiele.', descEn: 'Curator of Roman baths, temples, and public games.' },
  { level: 7, title: 'Prätor', titleEn: 'Praetor', latin: 'Praetor', minXp: 3550, icon: '⚖️', desc: 'Hoher Magistrat mit Imperium in den Provinzen.', descEn: 'High magistrate holding Imperium across the provinces.' },
  { level: 8, title: 'Konsul', titleEn: 'Consul', latin: 'Consul Romanus', minXp: 4800, icon: '🌿', desc: 'Höchstes Amt Roms – du kennst die wichtigsten Stätten Germaniens & Raetiens!', descEn: 'Highest office of Rome — you have mastered the Roman heritage of Germania & Raetia!' }
];

const LIMES_COORDS: [number, number][] = [
  [50.505, 7.325], [50.457, 7.475], [50.34, 7.72], [50.252, 7.869],
  [50.175, 8.211], [50.274, 8.568], [50.415, 8.75], [50.34, 8.98],
  [50.13, 9.01], [49.84, 9.15], [49.429, 9.426], [49.12, 9.57],
  [48.874, 9.645], [48.838, 10.093], [48.906, 10.145], [49.045, 10.484],
  [49.032, 10.962], [48.98, 11.42], [48.853, 11.774]
];

const GERMANY_OUTLINE: [number, number][] = [
  [54.9, 8.4], [54.4, 10.1], [54.5, 13.7], [53.9, 14.3], [52.6, 14.6],
  [51.1, 15.0], [50.3, 12.1], [48.8, 13.8], [47.5, 13.0], [47.3, 10.2],
  [47.6, 7.6], [49.0, 8.2], [49.2, 6.4], [50.1, 6.1], [51.1, 5.9],
  [51.9, 6.1], [53.3, 7.1], [53.9, 8.6], [54.9, 8.4]
];

const GERMAN_CITY_SUGGESTIONS: GeocodeSuggestion[] = [
  { label: 'Berlin, Deutschland', lat: 52.52, lng: 13.405 },
  { label: 'München, Deutschland', lat: 48.1351, lng: 11.582 },
  { label: 'Köln, Deutschland', lat: 50.9375, lng: 6.9603 },
  { label: 'Frankfurt am Main, Deutschland', lat: 50.1109, lng: 8.6821 },
  { label: 'Hamburg, Deutschland', lat: 53.5511, lng: 9.9937 },
  { label: 'Stuttgart, Deutschland', lat: 48.7758, lng: 9.1829 },
  { label: 'Düsseldorf, Deutschland', lat: 51.2277, lng: 6.7735 },
  { label: 'Trier, Deutschland', lat: 49.7596, lng: 6.6441 },
  { label: 'Mainz, Deutschland', lat: 49.9929, lng: 8.2473 },
  { label: 'Bonn, Deutschland', lat: 50.7374, lng: 7.0982 },
  { label: 'Augsburg, Deutschland', lat: 48.3705, lng: 10.8978 },
  { label: 'Regensburg, Deutschland', lat: 49.0134, lng: 12.1016 },
  { label: 'Nürnberg, Deutschland', lat: 49.4521, lng: 11.0767 },
  { label: 'Heidelberg, Deutschland', lat: 49.3988, lng: 8.6724 },
  { label: 'Freiburg im Breisgau, Deutschland', lat: 47.999, lng: 7.8421 },
  { label: 'Dortmund, Deutschland', lat: 51.5136, lng: 7.4653 },
  { label: 'Hannover, Deutschland', lat: 52.3759, lng: 9.732 },
  { label: 'Leipzig, Deutschland', lat: 51.3397, lng: 12.3731 }
];

const REGIONS: string[] = [
  'Rheinland / Niederrhein',
  'Mosel / Saar',
  'Rhein-Main / Taunus',
  'Limes / Süddeutschland',
  'Norddeutschland / Donau'
];

const CATEGORIES: string[] = [
  'Tor & Stadtmauer',
  'Thermen & Villa',
  'Amphitheater & Theater',
  'Kastell & Limes',
  'Museum & Park',
  'Wasserleitung & Brücke'
];

const REGION_EN: Record<string, string> = {
  'Rheinland / Niederrhein': 'Rhineland / Lower Rhine',
  'Mosel / Saar': 'Moselle / Saar',
  'Rhein-Main / Taunus': 'Rhine-Main / Taunus',
  'Limes / Süddeutschland': 'Limes / Southern Germany',
  'Norddeutschland / Donau': 'Northern Germany / Danube'
};

const CATEGORY_EN: Record<string, string> = {
  'Tor & Stadtmauer': 'Gate & City Wall',
  'Thermen & Villa': 'Baths & Villa',
  'Amphitheater & Theater': 'Amphitheatre & Theatre',
  'Kastell & Limes': 'Fort & Limes',
  'Museum & Park': 'Museum & Park',
  'Wasserleitung & Brücke': 'Aqueduct & Bridge'
};

// ============================================================================
// LOKALER SPEICHER-SCHLÜSSEL (KEIN TESTER-ACCOUNT)
// ============================================================================
const STORAGE_STATE_KEY = 'roemisches_deutschland_react_state_v2';
const STORAGE_MEMBER_KEY = 'roemisches_deutschland_react_member_v2';
const STORAGE_USERS_KEY = 'roemisches_deutschland_react_users_v2';
const STORAGE_LANG_KEY = 'roemisches_deutschland_react_lang_v2';

const LAUREL_PATH_D =
  'M9.2 19.6c-3.4-1.6-5.5-5-5.2-8.9.2-2.7 1.4-5.1 3.4-6.8.4.9.4 2-.2 2.9-.8 1.2-1.2 2.5-1.2 3.9 0 3 1.8 5.7 4.6 7l-1.4 1.9zm5.6 0l-1.4-1.9c2.8-1.3 4.6-4 4.6-7 0-1.4-.4-2.7-1.2-3.9-.6-.9-.6-2-.2-2.9 2 1.7 3.2 4.1 3.4 6.8.3 3.9-1.8 7.3-5.2 8.9zM6.5 9.2c-1.5-.3-2.6-1.4-2.8-2.9 1.5.2 2.6 1.3 2.8 2.9zm11 0c.2-1.6 1.3-2.7 2.8-2.9-.2 1.5-1.3 2.6-2.8 2.9zM6.1 13.4c-1.6.1-2.9-.7-3.5-2.1 1.5-.2 2.9.6 3.5 2.1zm11.8 0c.6-1.5 2-2.3 3.5-2.1-.6 1.4-1.9 2.2-3.5 2.1zM8 17c-1.5.5-3 0-4-1.2 1.4-.6 3-.1 4 1.2zm8 0c1-1.3 2.6-1.8 4-1.2-1 1.2-2.5 1.7-4 1.2zM12 20.8c-1.1 0-2-.5-2.6-1.2l1.2-1.2c.4.4.9.6 1.4.6s1-.2 1.4-.6l1.2 1.2c-.6.7-1.5 1.2-2.6 1.2z';

// ============================================================================
// HILFSFUNKTIONEN (GEO, ROUTENOPTIMIERER, CLUSTERING, SVG-FALLBACK)
// ============================================================================
function createEmptyState(): UserPersistedState {
  return {
    itinerary: [],
    visited: [],
    startType: 'none',
    startSpotId: SITES[0].id,
    homeAddress: null
  };
}

function sanitizePersistedState(raw: unknown): UserPersistedState {
  const base = createEmptyState();
  if (!raw || typeof raw !== 'object') return base;
  const record = raw as Record<string, unknown>;
  const validIds = new Set(SITES.map((s) => s.id));

  if (Array.isArray(record.itinerary)) {
    const validItin = record.itinerary.filter(
      (id): id is string => typeof id === 'string' && validIds.has(id)
    );
    base.itinerary = Array.from(new Set(validItin));
  }
  if (Array.isArray(record.visited)) {
    const validVisited = record.visited.filter(
      (id): id is string => typeof id === 'string' && validIds.has(id)
    );
    base.visited = Array.from(new Set(validVisited));
  }
  if (record.startType === 'none' || record.startType === 'spot' || record.startType === 'address') {
    base.startType = record.startType;
  }
  if (typeof record.startSpotId === 'string' && validIds.has(record.startSpotId)) {
    base.startSpotId = record.startSpotId;
  }
  if (record.homeAddress && typeof record.homeAddress === 'object') {
    const h = record.homeAddress as Record<string, unknown>;
    if (typeof h.lat === 'number' && typeof h.lng === 'number') {
      base.homeAddress = {
        label: String(h.label || ''),
        lat: h.lat,
        lng: h.lng,
        kind: h.kind === 'hotel' ? 'hotel' : 'home'
      };
    }
  }
  return base;
}

function readInitialMember(): MemberProfile | null {
  if (isFirebaseConfigured) return null;
  try {
    const raw = localStorage.getItem(STORAGE_MEMBER_KEY);
    if (raw === 'null') return null;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.email === 'string') return parsed;
    }
  } catch (_err) {
    // Kein automatischer Tester-Fallback
  }
  return null;
}

function readInitialState(): UserPersistedState {
  try {
    const hash = window.location.hash || '';
    if (hash.startsWith('#route=')) {
      const decoded = decodeURIComponent(hash.slice(7));
      return sanitizePersistedState(JSON.parse(atob(decoded)));
    }
  } catch (_err) {
    // Ignorieren
  }
  if (isFirebaseConfigured) return createEmptyState();
  try {
    const raw = localStorage.getItem(STORAGE_STATE_KEY);
    if (raw) return sanitizePersistedState(JSON.parse(raw));
  } catch (_err) {
    // Ignorieren
  }
  return createEmptyState();
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function calcTotalKm(
  ids: string[],
  startCoords: { lat: number; lng: number } | null
): number {
  const pts: { lat: number; lng: number }[] = [];
  if (startCoords) pts.push(startCoords);
  ids.forEach((id) => {
    const s = SITES.find((x) => x.id === id);
    if (s) pts.push({ lat: s.lat, lng: s.lng });
  });
  if (pts.length < 2) return 0;
  let km = 0;
  for (let i = 1; i < pts.length; i++) {
    km += haversineKm(pts[i - 1].lat, pts[i - 1].lng, pts[i].lat, pts[i].lng) * 1.22;
  }
  return Math.round(km);
}

function optimizeItineraryIds(
  ids: string[],
  startCoords: { lat: number; lng: number } | null
): string[] {
  const uniqueIds = Array.from(new Set(ids)).filter((id) => SITES.some((s) => s.id === id));
  if (uniqueIds.length <= 1) return uniqueIds;

  const remaining = uniqueIds
    .map((id) => SITES.find((s) => s.id === id))
    .filter((s): s is RomanSite => Boolean(s));
  const ordered: RomanSite[] = [];

  if (startCoords) {
    let bestIdx = 0;
    let bestDist = Infinity;
    remaining.forEach((s, idx) => {
      const d = haversineKm(startCoords.lat, startCoords.lng, s.lat, s.lng);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = idx;
      }
    });
    ordered.push(remaining.splice(bestIdx, 1)[0]);
  } else {
    remaining.sort((a, b) => b.lat - a.lat);
    ordered.push(remaining.shift()!);
  }

  while (remaining.length > 0) {
    const last = ordered[ordered.length - 1];
    let bestIdx = 0;
    let bestDist = Infinity;
    remaining.forEach((cand, idx) => {
      const d = haversineKm(last.lat, last.lng, cand.lat, cand.lng);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = idx;
      }
    });
    ordered.push(remaining.splice(bestIdx, 1)[0]);
  }

  const routeIds = ordered.map((s) => s.id);
  let improved = true;
  let guard = 0;
  while (improved && guard < 40) {
    improved = false;
    guard += 1;
    const startIdx = startCoords ? 0 : 1;
    for (let i = startIdx; i < routeIds.length - 1; i++) {
      for (let k = i + 1; k < routeIds.length; k++) {
        const candidate = [
          ...routeIds.slice(0, i),
          ...routeIds.slice(i, k + 1).reverse(),
          ...routeIds.slice(k + 1)
        ];
        if (calcTotalKm(candidate, startCoords) < calcTotalKm(routeIds, startCoords)) {
          routeIds.splice(0, routeIds.length, ...candidate);
          improved = true;
        }
      }
    }
  }
  return routeIds;
}

function clusterSitePoints(
  items: RomanSite[],
  projectFn: (lat: number, lng: number) => { x: number; y: number },
  radiusPx: number
): SiteCluster[] {
  const clusters: SiteCluster[] = [];
  items.forEach((site) => {
    const pt = projectFn(site.lat, site.lng);
    let target: SiteCluster | null = null;
    for (let i = 0; i < clusters.length; i++) {
      const c = clusters[i];
      if (Math.hypot(c.x - pt.x, c.y - pt.y) <= radiusPx) {
        target = c;
        break;
      }
    }
    if (target) {
      const n = target.sites.length;
      target.x = (target.x * n + pt.x) / (n + 1);
      target.y = (target.y * n + pt.y) / (n + 1);
      target.lat = (target.lat * n + site.lat) / (n + 1);
      target.lng = (target.lng * n + site.lng) / (n + 1);
      target.sites.push(site);
    } else {
      clusters.push({ x: pt.x, y: pt.y, lat: site.lat, lng: site.lng, sites: [site] });
    }
  });
  return clusters;
}

function getRankProgress(xp: number): { current: RomanRank; next: RomanRank | null; pct: number } {
  let current = ROMAN_RANKS[0];
  let next: RomanRank | null = null;
  for (let i = 0; i < ROMAN_RANKS.length; i++) {
    if (xp >= ROMAN_RANKS[i].minXp) {
      current = ROMAN_RANKS[i];
      next = ROMAN_RANKS[i + 1] || null;
    }
  }
  let pct = 100;
  if (next) {
    const span = Math.max(1, next.minXp - current.minXp);
    pct = Math.min(100, Math.max(0, Math.round(((xp - current.minXp) / span) * 100)));
  }
  return { current, next, pct };
}

function buildSvgFallbackDataUri(site: RomanSite, lang: Language): string {
  const cat = lang === 'en' ? CATEGORY_EN[site.category] || site.category : site.category;
  const badge = `${cat} · ${lang === 'en' ? 'Architectural preview' : 'Architektur-Vorschau'}`;
  const esc = (s: string) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f3ead8"/><stop offset="100%" stop-color="#dfd2ba"/></linearGradient></defs>
    <rect width="640" height="360" fill="url(#g)"/>
    <g fill="none" stroke="#c09b82" stroke-width="3" opacity="0.72">
      <polygon points="150,130 320,55 490,130"/>
      <line x1="175" y1="130" x2="175" y2="275"/>
      <line x1="255" y1="130" x2="255" y2="275"/>
      <line x1="385" y1="130" x2="385" y2="275"/>
      <line x1="465" y1="130" x2="465" y2="275"/>
      <line x1="130" y1="275" x2="510" y2="275"/>
    </g>
    <text x="320" y="168" text-anchor="middle" font-family="Georgia, serif" font-size="28" font-weight="700" fill="#292524">${esc(site.city)}</text>
    <text x="320" y="198" text-anchor="middle" font-family="Inter, sans-serif" font-size="14" fill="#57534e">${esc(site.name)}</text>
    <rect x="165" y="294" width="310" height="28" rx="14" fill="#292524" opacity="0.88"/>
    <text x="320" y="312" text-anchor="middle" font-family="Inter, sans-serif" font-size="11" fill="#f5f5f4">${esc(badge)}</text>
  </svg>`;
  return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
}

let lastGeocodeTimestamp = 0;

async function searchGermanAddresses(query: string, lang: Language): Promise<GeocodeSuggestion[]> {
  const q = query.trim();
  if (!q) return [];
  const lower = q.toLowerCase();
  const localMatches = GERMAN_CITY_SUGGESTIONS.filter((c) => c.label.toLowerCase().includes(lower));

  const now = Date.now();
  if (now - lastGeocodeTimestamp < 550 && localMatches.length > 0) {
    return localMatches;
  }
  lastGeocodeTimestamp = now;

  try {
    const res = await fetch(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lang=${lang}&limit=5&bbox=5.86,47.27,15.04,55.06`,
      { headers: { Accept: 'application/json' } }
    );
    if (res.ok) {
      const data = await res.json();
      if (data && Array.isArray(data.features) && data.features.length > 0) {
        const mapped: GeocodeSuggestion[] = data.features
          .filter((f: any) => f.geometry && Array.isArray(f.geometry.coordinates))
          .map((f: any) => {
            const p = f.properties || {};
            const parts = [
              p.name,
              p.street && p.housenumber ? `${p.street} ${p.housenumber}` : p.street,
              p.postcode,
              p.city,
              p.state
            ].filter(Boolean);
            return {
              label: Array.from(new Set(parts)).join(', ') || q,
              lng: Number(f.geometry.coordinates[0]),
              lat: Number(f.geometry.coordinates[1])
            };
          });
        if (mapped.length > 0) return mapped;
      }
    }
  } catch (_err) {
    // Fallback auf Nominatim / lokale Liste
  }

  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&countrycodes=de&limit=5&q=${encodeURIComponent(q)}`,
      { headers: { Accept: 'application/json' } }
    );
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        return data.map((item: any) => ({
          label: String(item.display_name || q),
          lat: parseFloat(item.lat),
          lng: parseFloat(item.lon)
        }));
      }
    }
  } catch (_err) {
    // Fallback auf lokale Liste
  }

  return localMatches;
}

// ============================================================================
// DYNAMIC LEAFLET LOADER HOOK
// ============================================================================
function useLeafletLoader(): boolean {
  const [ready, setReady] = useState<boolean>(
    () => typeof window !== 'undefined' && Boolean(window.L)
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.L) {
      setReady(true);
      return;
    }

    if (!document.getElementById('leaflet-css-cdn')) {
      const link = document.createElement('link');
      link.id = 'leaflet-css-cdn';
      link.rel = 'stylesheet';
      link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      document.head.appendChild(link);
    }

    const existingScript = document.getElementById('leaflet-js-cdn') as HTMLScriptElement | null;
    if (existingScript) {
      existingScript.addEventListener('load', () => setReady(true));
      return;
    }

    const script = document.createElement('script');
    script.id = 'leaflet-js-cdn';
    script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    script.async = true;
    script.onload = () => setReady(true);
    document.head.appendChild(script);
  }, []);

  return ready;
}

// ============================================================================
// UI-KLEINKOMPONENTEN
// ============================================================================
const LaurelBadge: React.FC<{ size?: number }> = ({ size = 18 }) => (
  <span
    className="visited-escudo"
    style={{ width: size, height: size }}
    aria-hidden="true"
  >
    <svg
      viewBox="0 0 24 24"
      style={{ width: Math.round(size * 0.65), height: Math.round(size * 0.65) }}
      className="fill-current"
    >
      <path d={LAUREL_PATH_D} />
    </svg>
  </span>
);

// ============================================================================
// INTERAKTIVE KARTE (LEAFLET + CANVAS FALLBACK)
// ============================================================================
interface InteractiveMapProps {
  leafletReady: boolean;
  mapMode: MapMode;
  onForceCanvas: () => void;
  lang: Language;
  showLimes: boolean;
  filteredSites: RomanSite[];
  itinerary: string[];
  visited: string[];
  selectedSiteId: string | null;
  startCoords: { lat: number; lng: number } | null;
  homeMarker: HomeAddress | null;
  onSelectSite: (siteId: string) => void;
}

const InteractiveMap: React.FC<InteractiveMapProps> = ({
  leafletReady,
  mapMode,
  onForceCanvas,
  lang,
  showLimes,
  filteredSites,
  itinerary,
  visited,
  selectedSiteId,
  startCoords,
  homeMarker,
  onSelectSite
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const leafletMapRef = useRef<any>(null);
  const layersRef = useRef<{
    route: any;
    limes: any;
    home: any;
    markers: any;
  }>({ route: null, limes: null, home: null, markers: null });
  const tileErrorCountRef = useRef<number>(0);

  const canvasViewRef = useRef({ centerLat: 50.85, centerLng: 10.1, zoom: 1.0 });
  const canvasHitboxesRef = useRef<
    Array<{ type: 'cluster' | 'site'; x: number; y: number; r: number; lat?: number; lng?: number; site?: RomanSite }>
  >([]);
  const dragRef = useRef({ active: false, x: 0, y: 0, moved: false });

  const latestPropsRef = useRef({
    filteredSites,
    itinerary,
    visited,
    selectedSiteId,
    startCoords,
    homeMarker,
    showLimes,
    lang,
    onSelectSite
  });
  latestPropsRef.current = {
    filteredSites,
    itinerary,
    visited,
    selectedSiteId,
    startCoords,
    homeMarker,
    showLimes,
    lang,
    onSelectSite
  };

  const rebuildLeafletOverlays = useCallback(() => {
    const map = leafletMapRef.current;
    const L = window.L;
    if (!map || !L) return;

    const {
      filteredSites: sitesNow,
      itinerary: itinNow,
      visited: visitedNow,
      selectedSiteId: selNow,
      startCoords: startNow,
      homeMarker: homeNow,
      showLimes: limesNow,
      lang: langNow,
      onSelectSite: selectCb
    } = latestPropsRef.current;

    const layers = layersRef.current;
    if (!layers.markers || !layers.home || !layers.route || !layers.limes) return;

    layers.limes.clearLayers();
    layers.route.clearLayers();

    const vectorRenderer = L.svg({ padding: 1.0 });

    if (limesNow) {
      L.polyline(LIMES_COORDS, {
        pane: 'routePane',
        renderer: vectorRenderer,
        color: '#f87171',
        weight: 3.5,
        opacity: 0.92,
        smoothFactor: 1.0
      }).addTo(layers.limes);
    }

    const routeLatLngs: [number, number][] = [];
    if (startNow) routeLatLngs.push([startNow.lat, startNow.lng]);
    itinNow.forEach((id) => {
      const s = SITES.find((x) => x.id === id);
      if (s) routeLatLngs.push([s.lat, s.lng]);
    });
    if (routeLatLngs.length >= 2) {
      L.polyline(routeLatLngs, {
        pane: 'routePane',
        renderer: vectorRenderer,
        color: '#1c1917',
        weight: 3,
        dashArray: '8 6',
        opacity: 0.88,
        smoothFactor: 1.0
      }).addTo(layers.route);
    }

    layers.home.clearLayers();
    if (homeNow) {
      const code = homeNow.kind === 'hotel' ? 'HTL' : 'HM';
      const homeIcon = L.divIcon({
        className: '',
        html: `<div class="home-pin-wrap"><div class="home-pin-halo"></div><div class="home-pin-diamond"><span>${code}</span></div></div>`,
        iconSize: [48, 48],
        iconAnchor: [24, 24]
      });
      L.marker([homeNow.lat, homeNow.lng], { icon: homeIcon, zIndexOffset: 1600 })
        .bindTooltip(homeNow.label, { direction: 'top', offset: [0, -18], className: 'roman-tip' })
        .addTo(layers.home);
    }

    layers.markers.clearLayers();

    const itinerarySet = new Set(itinNow);
    const nonItinerarySites = sitesNow.filter((s) => !itinerarySet.has(s.id));
    const itinerarySites = itinNow
      .map((id) => SITES.find((s) => s.id === id))
      .filter((s): s is RomanSite => Boolean(s));

    const zoom = map.getZoom();
    const clusterRadius = zoom >= 10 ? 0 : zoom >= 8 ? 26 : 42;
    const groups: SiteCluster[] =
      clusterRadius > 0
        ? clusterSitePoints(
            nonItinerarySites,
            (lat, lng) => map.latLngToContainerPoint([lat, lng]),
            clusterRadius
          )
        : nonItinerarySites.map((s) => ({ x: 0, y: 0, lat: s.lat, lng: s.lng, sites: [s] }));

    groups.forEach((grp) => {
      if (grp.sites.length > 1) {
        const cIcon = L.divIcon({
          className: '',
          html: `<div class="cluster-pin">${grp.sites.length}</div>`,
          iconSize: [38, 38],
          iconAnchor: [19, 19]
        });
        const m = L.marker([grp.lat, grp.lng], { icon: cIcon, zIndexOffset: 300 });
        const tip =
          langNow === 'en'
            ? `${grp.sites.length} Roman sites — click to zoom in`
            : `${grp.sites.length} römische Orte – zum Zoomen klicken`;
        m.bindTooltip(tip, { direction: 'top', offset: [0, -16], className: 'roman-tip' });
        m.on('click', () => {
          const bounds = L.latLngBounds(grp.sites.map((s) => [s.lat, s.lng]));
          map.fitBounds(bounds.pad(0.35), { maxZoom: Math.min(13, zoom + 3) });
        });
        layers.markers.addLayer(m);
      } else {
        const site = grp.sites[0];
        const isVis = visitedNow.includes(site.id);
        const isSel = site.id === selNow;
        const colorCls = site.isFree ? 'free' : 'paid';
        const badgeHtml = isVis
          ? `<span class="visited-escudo visited-escudo-pin"><svg viewBox="0 0 24 24" class="w-3 h-3 fill-current"><path d="${LAUREL_PATH_D}"/></svg></span>`
          : '';
        const pIcon = L.divIcon({
          className: '',
          html: `<div class="roman-pin-wrap"><div class="roman-pin ${colorCls} ${isVis ? 'is-visited' : ''} ${isSel ? 'selected' : ''}">•</div>${badgeHtml}</div>`,
          iconSize: [34, 34],
          iconAnchor: [17, 17]
        });
        const m = L.marker([site.lat, site.lng], { icon: pIcon, zIndexOffset: isSel ? 900 : 200 });
        m.bindTooltip(`${site.name} (${site.city})`, { direction: 'top', offset: [0, -15], className: 'roman-tip' });
        m.on('click', () => selectCb(site.id));
        layers.markers.addLayer(m);
      }
    });

    itinerarySites.forEach((site, idx) => {
      const isVis = visitedNow.includes(site.id);
      const isSel = site.id === selNow;
      const badgeHtml = isVis
        ? `<span class="visited-escudo visited-escudo-pin"><svg viewBox="0 0 24 24" class="w-3 h-3 fill-current"><path d="${LAUREL_PATH_D}"/></svg></span>`
        : '';
      const pIcon = L.divIcon({
        className: '',
        html: `<div class="roman-pin-wrap"><div class="roman-pin in-itinerary ${isVis ? 'is-visited' : ''} ${isSel ? 'selected' : ''}">${idx + 1}</div>${badgeHtml}</div>`,
        iconSize: [34, 34],
        iconAnchor: [17, 17]
      });
      const m = L.marker([site.lat, site.lng], { icon: pIcon, zIndexOffset: isSel ? 1500 : 1100 + idx });
      m.bindTooltip(`#${idx + 1} · ${site.name} (${site.city})`, { direction: 'top', offset: [0, -15], className: 'roman-tip' });
      m.on('click', () => selectCb(site.id));
      layers.markers.addLayer(m);
    });
  }, []);

  useEffect(() => {
    if (!leafletReady || !mapContainerRef.current || leafletMapRef.current) return;
    const L = window.L;
    if (!L) return;

    const map = L.map(mapContainerRef.current, {
      center: [50.45, 9.6],
      zoom: 6,
      minZoom: 5,
      maxZoom: 16,
      maxBounds: [
        [46.4, 4.5],
        [55.8, 16.5]
      ],
      maxBoundsViscosity: 0.75,
      zoomControl: false
    });

    const routePane = map.createPane('routePane');
    routePane.style.zIndex = '420';
    routePane.style.pointerEvents = 'none';

    const tileLayer = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: 'Tiles &copy; Esri &mdash; OpenStreetMap contributors',
        maxZoom: 18
      }
    );

    tileLayer.on('tileerror', () => {
      tileErrorCountRef.current += 1;
      if (tileErrorCountRef.current >= 10) {
        onForceCanvas();
      }
    });
    tileLayer.addTo(map);

    layersRef.current = {
      limes: L.layerGroup().addTo(map),
      route: L.layerGroup().addTo(map),
      home: L.layerGroup().addTo(map),
      markers: L.layerGroup().addTo(map)
    };

    leafletMapRef.current = map;

    const syncOverlays = () => {
      window.requestAnimationFrame(() => rebuildLeafletOverlays());
    };
    map.on('zoomend moveend', syncOverlays);

    rebuildLeafletOverlays();

    return () => {
      map.off('zoomend moveend', syncOverlays);
      map.remove();
      leafletMapRef.current = null;
    };
  }, [leafletReady, onForceCanvas, rebuildLeafletOverlays]);

  useEffect(() => {
    if (mapMode === 'leaflet' && leafletMapRef.current) {
      const map = leafletMapRef.current;
      const t1 = window.setTimeout(() => {
        map.invalidateSize(true);
        rebuildLeafletOverlays();
      }, 30);
      const t2 = window.setTimeout(() => {
        map.invalidateSize(true);
        rebuildLeafletOverlays();
      }, 160);
      return () => {
        window.clearTimeout(t1);
        window.clearTimeout(t2);
      };
    }
    return undefined;
  }, [mapMode, filteredSites, itinerary, visited, selectedSiteId, startCoords, homeMarker, showLimes, lang, rebuildLeafletOverlays]);

  const drawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || mapMode !== 'canvas') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const view = canvasViewRef.current;
    const project = (lat: number, lng: number) => {
      const baseScale = Math.min(w, h) * 0.115 * view.zoom;
      return {
        x: w / 2 + (lng - view.centerLng) * baseScale,
        y: h / 2 - (lat - view.centerLat) * baseScale * 1.48
      };
    };

    ctx.fillStyle = '#ece5d6';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#dfd6c4';
    ctx.lineWidth = 1;
    for (let gx = 0; gx < w; gx += 48) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }
    for (let gy = 0; gy < h; gy += 48) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    ctx.save();
    ctx.beginPath();
    GERMANY_OUTLINE.forEach(([lat, lng], idx) => {
      const p = project(lat, lng);
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
    ctx.fillStyle = '#f8f4ea';
    ctx.fill();
    ctx.strokeStyle = '#8b7e6a';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    if (showLimes) {
      ctx.save();
      ctx.strokeStyle = '#f87171';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      LIMES_COORDS.forEach(([lat, lng], idx) => {
        const p = project(lat, lng);
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();
      ctx.restore();
    }

    const routePts: { lat: number; lng: number }[] = [];
    if (startCoords) routePts.push(startCoords);
    itinerary.forEach((id) => {
      const s = SITES.find((x) => x.id === id);
      if (s) routePts.push({ lat: s.lat, lng: s.lng });
    });
    if (routePts.length >= 2) {
      ctx.save();
      ctx.strokeStyle = '#1c1917';
      ctx.lineWidth = 2.6;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      routePts.forEach((pt, idx) => {
        const p = project(pt.lat, pt.lng);
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();
      ctx.restore();
    }

    if (homeMarker) {
      const hp = project(homeMarker.lat, homeMarker.lng);
      ctx.save();
      ctx.beginPath();
      ctx.arc(hp.x, hp.y, 21, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(59, 130, 246, 0.22)';
      ctx.fill();
      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.translate(hp.x, hp.y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#1d4ed8';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.fillRect(-11, -11, 22, 22);
      ctx.strokeRect(-11, -11, 22, 22);
      ctx.rotate(-Math.PI / 4);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 9px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(homeMarker.kind === 'hotel' ? 'HTL' : 'HM', 0, 0.5);
      ctx.restore();
    }

    const itinerarySet = new Set(itinerary);
    const nonItinSites = filteredSites.filter((s) => !itinerarySet.has(s.id));
    const itinSites = itinerary
      .map((id) => SITES.find((s) => s.id === id))
      .filter((s): s is RomanSite => Boolean(s));

    const clusterRadius = view.zoom >= 2.2 ? 0 : view.zoom >= 1.5 ? 24 : 38;
    const groups =
      clusterRadius > 0
        ? clusterSitePoints(nonItinSites, project, clusterRadius)
        : nonItinSites.map((s) => ({ ...project(s.lat, s.lng), lat: s.lat, lng: s.lng, sites: [s] }));

    const hitboxes: typeof canvasHitboxesRef.current = [];

    const drawSinglePin = (site: RomanSite, x: number, y: number, stopNumber: number | null) => {
      const isVis = visited.includes(site.id);
      const isSel = site.id === selectedSiteId;
      const r = isSel ? 15 : 13;

      if (isVis) {
        ctx.beginPath();
        ctx.arc(x, y, r + 4, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(16, 185, 129, 0.35)';
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = stopNumber !== null ? '#eab308' : site.isFree ? '#15803d' : '#991b1b';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();

      if (stopNumber !== null) {
        ctx.fillStyle = '#1c1917';
        ctx.font = '800 11px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(stopNumber), x, y + 0.5);
      } else {
        ctx.beginPath();
        ctx.arc(x, y, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
      }

      if (isVis) {
        ctx.beginPath();
        ctx.arc(x + r - 1, y - r + 1, 7, 0, Math.PI * 2);
        ctx.fillStyle = '#047857';
        ctx.fill();
        ctx.strokeStyle = '#a7f3d0';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.fillStyle = '#fef08a';
        ctx.font = '700 8px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('🌿', x + r - 1, y - r + 1.5);
      }
      hitboxes.push({ type: 'site', x, y, r: 18, site });
    };

    groups.forEach((grp) => {
      if (grp.sites.length > 1) {
        ctx.beginPath();
        ctx.arc(grp.x, grp.y, 17, 0, Math.PI * 2);
        ctx.fillStyle = '#991b1b';
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 12px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(grp.sites.length), grp.x, grp.y + 0.5);
        hitboxes.push({ type: 'cluster', x: grp.x, y: grp.y, r: 20, lat: grp.lat, lng: grp.lng });
      } else {
        drawSinglePin(grp.sites[0], grp.x, grp.y, null);
      }
    });

    itinSites.forEach((site, idx) => {
      const p = project(site.lat, site.lng);
      drawSinglePin(site, p.x, p.y, idx + 1);
    });

    canvasHitboxesRef.current = hitboxes;
  }, [mapMode, showLimes, startCoords, itinerary, homeMarker, filteredSites, visited, selectedSiteId]);

  useEffect(() => {
    if (mapMode !== 'canvas') return;
    drawCanvas();
    const onResize = () => drawCanvas();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [mapMode, drawCanvas]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragRef.current = { active: true, x: e.clientX, y: e.clientY, moved: false };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active || mapMode !== 'canvas') return;
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) dragRef.current.moved = true;
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const baseScale = Math.min(rect.width, rect.height) * 0.115 * canvasViewRef.current.zoom;
    canvasViewRef.current.centerLng -= dx / baseScale;
    canvasViewRef.current.centerLat += dy / (baseScale * 1.48);
    dragRef.current.x = e.clientX;
    dragRef.current.y = e.clientY;
    drawCanvas();
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (mapMode !== 'canvas') return;
    const factor = e.deltaY < 0 ? 1.18 : 0.85;
    canvasViewRef.current.zoom = Math.max(0.7, Math.min(4.5, canvasViewRef.current.zoom * factor));
    drawCanvas();
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (dragRef.current.moved || mapMode !== 'canvas') return;
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const hitboxes = canvasHitboxesRef.current;
    for (let i = hitboxes.length - 1; i >= 0; i--) {
      const hb = hitboxes[i];
      if (Math.hypot(hb.x - x, hb.y - y) <= hb.r) {
        if (hb.type === 'cluster' && hb.lat !== undefined && hb.lng !== undefined) {
          canvasViewRef.current.centerLat = hb.lat;
          canvasViewRef.current.centerLng = hb.lng;
          canvasViewRef.current.zoom = Math.min(4.0, canvasViewRef.current.zoom * 1.75);
          drawCanvas();
        } else if (hb.site) {
          onSelectSite(hb.site.id);
        }
        return;
      }
    }
  };

  return (
    <>
      <div
        ref={mapContainerRef}
        className="absolute inset-0 z-0"
        style={{ display: mapMode === 'leaflet' ? 'block' : 'none' }}
      />
      <canvas
        ref={canvasRef}
        className="absolute inset-0 z-10 w-full h-full touch-none cursor-grab active:cursor-grabbing"
        style={{ display: mapMode === 'canvas' ? 'block' : 'none' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onWheel={handleWheel}
        onClick={handleCanvasClick}
      />
    </>
  );
};

// ============================================================================
// DETAIL-DRAWER (MIT BILD, QUELLE/ATTRIBUTION & SVG-FALLBACK)
// ============================================================================
interface SiteDrawerProps {
  site: RomanSite | null;
  lang: Language;
  inItinerary: boolean;
  isVisited: boolean;
  isLoggedIn: boolean;
  onClose: () => void;
  onToggleItinerary: (siteId: string) => void;
  onToggleVisited: (siteId: string) => void;
}

const SiteDrawer: React.FC<SiteDrawerProps> = ({
  site,
  lang,
  inItinerary,
  isVisited,
  isLoggedIn,
  onClose,
  onToggleItinerary,
  onToggleVisited
}) => {
  const [imgSrc, setImgSrc] = useState<string>('');
  const [usingFallback, setUsingFallback] = useState<boolean>(false);

  useEffect(() => {
    if (!site) return;
    if (site.image) {
      setImgSrc(site.image);
      setUsingFallback(false);
    } else {
      setImgSrc(buildSvgFallbackDataUri(site, lang));
      setUsingFallback(true);
    }
  }, [site, lang]);

  if (!site) return null;

  const regionText = lang === 'en' ? REGION_EN[site.region] || site.region : site.region;
  const catText = lang === 'en' ? CATEGORY_EN[site.category] || site.category : site.category;

  return (
    <aside
      className="fixed top-0 right-0 h-full w-full sm:w-96 bg-stone-50 border-l border-stone-300 shadow-2xl z-30 flex flex-col"
      aria-live="polite"
    >
      <div className="p-4 border-b border-stone-200 flex items-start justify-between gap-2 bg-white">
        <div>
          <p className="text-[11px] uppercase tracking-wider font-semibold text-amber-800">
            {site.city} · {regionText}
          </p>
          <h2 className="text-lg font-bold text-stone-900 leading-snug">{site.name}</h2>
          <div className="flex flex-wrap items-center gap-1.5 mt-1">
            <span className="text-[11px] text-stone-500">{catText}</span>
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
              +{site.xp} XP
            </span>
            {isVisited && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-950 text-emerald-300 border border-emerald-500/60">
                <LaurelBadge size={14} />
                <span>{lang === 'en' ? 'Visited' : 'Besucht'}</span>
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg hover:bg-stone-100 text-stone-600 font-bold"
          aria-label="Close"
        >
          ✕
        </button>
      </div>

      <div className="p-4 space-y-3 overflow-y-auto flex-1 text-sm">
        <div className="space-y-1.5">
          <div className="relative rounded-xl overflow-hidden border border-stone-200 bg-stone-200 aspect-[16/9]">
            <img
              src={imgSrc}
              alt={site.name}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => {
                if (!usingFallback) {
                  setUsingFallback(true);
                  setImgSrc(buildSvgFallbackDataUri(site, lang));
                }
              }}
              className="w-full h-full object-cover"
            />
          </div>
          <p className="text-[11px] text-stone-500 px-0.5 leading-snug">
            {usingFallback
              ? lang === 'en'
                ? 'Schematic architectural preview (external photo unavailable)'
                : 'Schematische Architektur-Vorschau (externes Foto nicht geladen)'
              : `${lang === 'en' ? 'Source / Attribution' : 'Quelle / Attribution'}: ${site.imageCredit}`}
          </p>
        </div>

        <div
          className={`p-3 rounded-xl border text-xs font-semibold ${
            site.isFree
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          {site.isFree
            ? lang === 'en'
              ? 'Free entry (€0) · Publicly accessible'
              : 'Eintritt frei (0 €) · Frei zugänglich'
            : lang === 'en'
              ? `Paid entry · Approx. €${site.priceEur}`
              : `Eintrittspflichtig · Richtwert ca. ${site.priceEur} €`}
        </div>

        <p className="text-stone-700 leading-relaxed text-xs sm:text-sm">
          {lang === 'en' ? site.descriptionEn : site.description}
        </p>

        <a
          href={site.website}
          target="_blank"
          rel="noopener noreferrer"
          className="block w-full text-center py-2.5 px-4 rounded-xl bg-white hover:bg-stone-100 border border-stone-300 text-stone-900 font-semibold text-xs transition"
        >
          {lang === 'en' ? 'Open official website ↗' : 'Offizielle Website öffnen ↗'}
        </a>

        <button
          type="button"
          onClick={() => onToggleItinerary(site.id)}
          className={`w-full py-2.5 px-4 rounded-xl font-semibold text-xs transition ${
            inItinerary
              ? 'bg-yellow-500 hover:bg-yellow-400 text-stone-950 font-bold'
              : 'bg-amber-700 hover:bg-amber-600 text-white'
          }`}
        >
          {inItinerary
            ? lang === 'en'
              ? '✓ In itinerary (Remove)'
              : '✓ Im Itinerarium (Entfernen)'
            : lang === 'en'
              ? '+ Add to itinerary'
              : '+ Zum Itinerarium hinzufügen'}
        </button>

        <button
          type="button"
          onClick={() => onToggleVisited(site.id)}
          className={`w-full py-2.5 px-4 rounded-xl font-semibold text-xs transition ${
            isVisited
              ? 'bg-emerald-800 hover:bg-emerald-700 text-emerald-50'
              : 'bg-white hover:bg-stone-100 border border-stone-300 text-stone-900'
          }`}
        >
          {isVisited
            ? lang === 'en'
              ? '✓ Visited (Remove mark)'
              : '✓ Besucht (Markierung entfernen)'
            : isLoggedIn
              ? lang === 'en'
                ? `Mark as visited (+${site.xp} XP)`
                : `Als besucht markieren (+${site.xp} XP sammeln)`
              : lang === 'en'
                ? 'Mark as visited (XP requires account)'
                : 'Als besucht markieren (XP nur mit Account)'}
        </button>

        <p className="text-[11px] text-stone-500">
          {lang === 'en'
            ? 'Note: Ticket prices are estimates — please verify on site or via the official website.'
            : 'Hinweis: Eintrittspreise sind Richtwerte – bitte vor Ort / auf der Website prüfen.'}
        </p>
      </div>
    </aside>
  );
};

// ============================================================================
// ITINERARIUM-SIDEBAR & KI-ROUTENOPTIMIERER
// ============================================================================
interface ItinerarySidebarProps {
  open: boolean;
  lang: Language;
  state: UserPersistedState;
  isLoggedIn: boolean;
  startCoords: { lat: number; lng: number } | null;
  aiNote: string | null;
  onlyItinerary: boolean;
  onToggleOnlyItinerary: () => void;
  onClose: () => void;
  onChangeStartType: (next: StartType) => void;
  onChangeStartSpot: (spotId: string) => void;
  onSelectHomeAddress: (addr: HomeAddress) => void;
  onOpenLogin: () => void;
  onOptimize: () => void;
  onQuickAdd: (siteId: string) => void;
  onMoveStop: (idx: number, dir: -1 | 1) => void;
  onRemoveStop: (siteId: string) => void;
  onClear: () => void;
  onOpenShare: () => void;
}

const ItinerarySidebar: React.FC<ItinerarySidebarProps> = ({
  open,
  lang,
  state,
  isLoggedIn,
  startCoords,
  aiNote,
  onlyItinerary,
  onToggleOnlyItinerary,
  onClose,
  onChangeStartType,
  onChangeStartSpot,
  onSelectHomeAddress,
  onOpenLogin,
  onOptimize,
  onQuickAdd,
  onMoveStop,
  onRemoveStop,
  onClear,
  onOpenShare
}) => {
  const [addrQuery, setAddrQuery] = useState<string>(state.homeAddress?.label || '');
  const [addrResults, setAddrResults] = useState<GeocodeSuggestion[]>([]);

  useEffect(() => {
    setAddrQuery(state.homeAddress?.label || '');
  }, [state.homeAddress]);

  if (!open) return null;

  const km = calcTotalKm(state.itinerary, startCoords);
  const totalMins = Math.round((km / 78) * 60);
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  const eur = state.itinerary.reduce((acc, id) => {
    const s = SITES.find((x) => x.id === id);
    return acc + (s && !s.isFree ? s.priceEur : 0);
  }, 0);

  const remainingSites = SITES.filter((s) => !state.itinerary.includes(s.id));

  const handleGeocode = async () => {
    if (!isLoggedIn) return;
    const res = await searchGermanAddresses(addrQuery, lang);
    setAddrResults(res);
  };

  return (
    <section className="fixed top-0 right-0 h-full z-30 w-full sm:w-[440px] max-h-screen bg-stone-50/98 backdrop-blur border-l border-stone-300 shadow-2xl flex flex-col overflow-hidden">
      <div className="px-4 py-3 bg-stone-900 text-stone-50 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-bold">
            {lang === 'en' ? 'Itinerary & AI Route Optimizer' : 'Itinerarium & KI-Routenoptimierer'}
          </h3>
          <p className="text-[11px] text-stone-300">
            {lang === 'en'
              ? 'Shortest geographic route (Haversine + Nearest Neighbor + 2-opt)'
              : 'Kürzester geografischer Weg (Haversine + Nearest Neighbor + 2-opt)'}
          </p>
        </div>
        <button type="button" onClick={onClose} className="px-2 py-1 rounded hover:bg-stone-800 text-xs">
          ✕
        </button>
      </div>

      <div className="p-3 border-b border-stone-200 bg-white space-y-2 shrink-0">
        <div className="space-y-1.5 bg-stone-50 border border-stone-200 rounded-xl p-2.5">
          <div className="flex items-center gap-2">
            <label className="text-[11px] font-semibold text-stone-700 shrink-0">
              {lang === 'en' ? 'Start point:' : 'Startpunkt:'}
            </label>
            <select
              value={state.startType}
              onChange={(e) => onChangeStartType(e.target.value as StartType)}
              className="text-xs border border-stone-300 rounded-lg px-2 py-1 bg-white flex-1"
            >
              <option value="none">{lang === 'en' ? 'No fixed start point' : 'Kein fixer Startpunkt'}</option>
              <option value="spot">{lang === 'en' ? 'Site on the map' : 'Spot auf der Karte'}</option>
              <option value="address">{lang === 'en' ? 'Home / Hotel address' : 'Home- / Hoteladresse'}</option>
            </select>
          </div>

          {state.startType === 'spot' && (
            <select
              value={state.startSpotId}
              onChange={(e) => onChangeStartSpot(e.target.value)}
              className="w-full text-xs border border-stone-300 rounded-lg px-2 py-1 bg-white"
            >
              {SITES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.city})
                </option>
              ))}
            </select>
          )}

          {state.startType === 'address' && (
            <div className="relative space-y-1.5">
              {!isLoggedIn && (
                <div className="flex items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2 text-[11px] text-amber-900">
                  <span>
                    {lang === 'en'
                      ? 'Please log in first to use a Home / Hotel address.'
                      : 'Bitte zuerst einloggen, um eine Home-/Hoteladresse zu nutzen.'}
                  </span>
                  <button
                    type="button"
                    onClick={onOpenLogin}
                    className="px-2 py-1 rounded-md bg-amber-700 hover:bg-amber-600 text-white font-semibold shrink-0"
                  >
                    {lang === 'en' ? 'Log in' : 'Einloggen'}
                  </button>
                </div>
              )}
              <div className="flex gap-1.5">
                <input
                  type="text"
                  disabled={!isLoggedIn}
                  value={addrQuery}
                  onChange={(e) => setAddrQuery(e.target.value)}
                  placeholder={lang === 'en' ? 'Enter address or city in Germany...' : 'Adresse oder Stadt in Deutschland eingeben...'}
                  className="flex-1 text-xs border border-stone-300 rounded-lg px-2.5 py-1 bg-white disabled:bg-stone-100 disabled:text-stone-400"
                />
                <button
                  type="button"
                  disabled={!isLoggedIn}
                  onClick={handleGeocode}
                  className="text-xs px-2.5 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-white font-medium disabled:opacity-50"
                >
                  {lang === 'en' ? 'Search' : 'Suchen'}
                </button>
              </div>
              {addrResults.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-stone-300 rounded-lg shadow-lg z-40 max-h-40 overflow-y-auto">
                  {addrResults.map((r, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        onSelectHomeAddress({
                          label: r.label,
                          lat: r.lat,
                          lng: r.lng,
                          kind: state.homeAddress?.kind || 'home'
                        });
                        setAddrResults([]);
                      }}
                      className="w-full text-left px-2.5 py-1.5 text-xs hover:bg-stone-100 border-b last:border-b-0 border-stone-200"
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onOptimize}
          className="w-full text-xs bg-emerald-700 hover:bg-emerald-600 text-white font-semibold px-3 py-2 rounded-lg transition"
        >
          {lang === 'en' ? 'Optimize shortest geographic route' : 'KI-Route berechnen (kürzester Weg)'}
        </button>

        <button
          type="button"
          aria-pressed={onlyItinerary}
          onClick={onToggleOnlyItinerary}
          className={`w-full text-xs font-semibold px-3 py-1.5 rounded-lg border transition flex items-center justify-center gap-1.5 ${
            onlyItinerary
              ? 'bg-yellow-400 hover:bg-yellow-300 text-stone-950 border-yellow-500'
              : 'bg-stone-50 hover:bg-stone-100 text-stone-800 border-stone-300'
          }`}
        >
          <span className={`w-2 h-2 rounded-full ${onlyItinerary ? 'bg-stone-950' : 'bg-yellow-500'}`} />
          <span>
            {onlyItinerary
              ? lang === 'en'
                ? 'Showing itinerary route only (Show all)'
                : 'Nur Itinerarium-Route sichtbar (Alle zeigen)'
              : lang === 'en'
                ? 'Show only itinerary route on map'
                : 'Nur Itinerarium-Route auf Karte zeigen'}
          </span>
        </button>

        <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
          <div className="bg-stone-100 rounded-lg py-1.5 px-2">
            <span className="text-stone-500 block">{lang === 'en' ? 'Total distance' : 'Gesamtstrecke'}</span>
            <strong>{km} km</strong>
          </div>
          <div className="bg-stone-100 rounded-lg py-1.5 px-2">
            <span className="text-stone-500 block">{lang === 'en' ? 'Est. driving' : 'Fahrzeit (ca.)'}</span>
            <strong>{hrs}h {mins}m</strong>
          </div>
          <div className="bg-stone-100 rounded-lg py-1.5 px-2">
            <span className="text-stone-500 block">{lang === 'en' ? 'Est. entry' : 'Richtwert Eintritt'}</span>
            <strong>{eur} €</strong>
          </div>
        </div>
      </div>

      <div className="px-3 pt-2 flex items-center justify-between text-[11px] text-stone-600 shrink-0">
        <span>{lang === 'en' ? 'Add stop:' : 'Stop hinzufügen:'}</span>
        <select
          value=""
          onChange={(e) => {
            if (e.target.value) onQuickAdd(e.target.value);
          }}
          className="text-xs border border-stone-300 rounded-lg px-2 py-0.5 bg-white max-w-[270px]"
        >
          <option value="">{lang === 'en' ? '+ Select a site...' : '+ Sehenswürdigkeit wählen...'}</option>
          {remainingSites.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({s.city})
            </option>
          ))}
        </select>
      </div>

      <div className="p-3 space-y-2 overflow-y-auto flex-1 min-h-0 text-xs">
        {state.itinerary.length === 0 ? (
          <div className="p-4 text-center text-stone-500 bg-white border border-stone-200 rounded-xl">
            {lang === 'en'
              ? 'No stops in your itinerary yet. Click a map pin or pick a site above.'
              : 'Noch keine Ziele im Itinerarium. Klicke auf einen Pin auf der Karte oder wähle oben einen Spot.'}
          </div>
        ) : (
          state.itinerary.map((id, idx) => {
            const s = SITES.find((x) => x.id === id);
            if (!s) return null;
            const isVis = state.visited.includes(s.id);
            return (
              <div
                key={s.id}
                className="p-2.5 bg-white border border-stone-200 rounded-xl flex items-center justify-between gap-2 shadow-sm"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-full bg-yellow-400 text-stone-950 font-bold text-[11px] inline-flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <span className="font-semibold text-stone-900 truncate">{s.name}</span>
                    {isVis && <LaurelBadge size={17} />}
                  </div>
                  <div className="text-[11px] text-stone-500 mt-0.5 pl-6">
                    {s.city} · {s.isFree ? (lang === 'en' ? 'Free' : 'Kostenfrei') : `~${s.priceEur} €`} · +{s.xp} XP
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => onMoveStop(idx, -1)}
                    className="px-1.5 py-1 rounded bg-stone-100 hover:bg-stone-200 text-stone-700 disabled:opacity-40"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    disabled={idx === state.itinerary.length - 1}
                    onClick={() => onMoveStop(idx, 1)}
                    className="px-1.5 py-1 rounded bg-stone-100 hover:bg-stone-200 text-stone-700 disabled:opacity-40"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveStop(s.id)}
                    className="px-1.5 py-1 rounded text-red-700 hover:bg-red-50 font-bold"
                  >
                    ✕
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="px-3 py-2.5 bg-stone-100 border-t border-stone-200 flex items-center justify-between gap-2 text-[11px] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button type="button" onClick={onClear} className="text-red-700 hover:underline font-medium shrink-0">
            {lang === 'en' ? 'Clear' : 'Leeren'}
          </button>
          <span className="text-stone-600 truncate">
            {aiNote || (lang === 'en' ? 'Manual order active' : 'Manuelle Reihenfolge aktiv')}
          </span>
        </div>
        <button
          type="button"
          onClick={onOpenShare}
          className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-600 text-white text-xs font-semibold shrink-0"
        >
          {lang === 'en' ? 'Share ↗' : 'Teilen ↗'}
        </button>
      </div>
    </section>
  );
};

// ============================================================================
// TEILEN-MODAL & LEGAL-MODAL
// ============================================================================
const ShareModal: React.FC<{
  open: boolean;
  lang: Language;
  state: UserPersistedState;
  onClose: () => void;
}> = ({ open, lang, state, onClose }) => {
  const [status, setStatus] = useState<string>('');
  if (!open) return null;

  const payload = btoa(
    JSON.stringify({
      itinerary: state.itinerary,
      startType: state.startType,
      startSpotId: state.startSpotId
    })
  );
  const base = typeof window !== 'undefined' ? window.location.href.split('#')[0] : '';
  const url = `${base}#route=${encodeURIComponent(payload)}`;
  const names = state.itinerary
    .map((id, i) => {
      const s = SITES.find((x) => x.id === id);
      return s ? `${i + 1}. ${s.name} (${s.city})` : '';
    })
    .filter(Boolean)
    .join('\n');
  const summary = `${lang === 'en' ? 'Roman Sights in Germany' : 'Römer-Map Deutschland'}:\n${names || '-'}\n${url}`;

  const copyText = (text: string, msg: string) => {
    try {
      navigator.clipboard?.writeText(text);
      setStatus(msg);
    } catch (_err) {
      setStatus(msg);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
      <div className="bg-stone-50 border border-stone-300 rounded-2xl max-w-md w-full shadow-2xl overflow-hidden flex flex-col">
        <div className="px-4 py-3 bg-stone-900 text-stone-50 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold">{lang === 'en' ? 'Share Itinerary' : 'Itinerarium teilen'}</h3>
            <p className="text-[11px] text-stone-300">
              {lang === 'en' ? 'Send route as link or message' : 'Route als Link oder Nachricht senden'}
            </p>
          </div>
          <button type="button" onClick={onClose} className="px-2 py-1 rounded hover:bg-stone-800 text-xs">
            ✕
          </button>
        </div>
        <div className="p-4 space-y-3 text-xs">
          <div className="flex gap-1.5">
            <input
              type="text"
              readOnly
              value={url}
              className="flex-1 border border-stone-300 rounded-lg px-2.5 py-1.5 bg-white text-[11px] text-stone-700"
            />
            <button
              type="button"
              onClick={() => copyText(url, lang === 'en' ? 'Link copied!' : 'Link kopiert!')}
              className="px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 text-white font-semibold shrink-0"
            >
              {lang === 'en' ? 'Copy link' : 'Link kopieren'}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <a
              href={`https://wa.me/?text=${encodeURIComponent(summary)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="py-2 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-semibold text-center"
            >
              WhatsApp
            </a>
            <a
              href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(summary)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="py-2 px-3 rounded-xl bg-stone-800 hover:bg-stone-700 text-white font-semibold text-center"
            >
              X / Twitter
            </a>
            <a
              href={`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(summary)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="py-2 px-3 rounded-xl bg-sky-700 hover:bg-sky-600 text-white font-semibold text-center"
            >
              Telegram
            </a>
            <button
              type="button"
              onClick={() => copyText(summary, lang === 'en' ? 'Route text copied!' : 'Routen-Text kopiert!')}
              className="py-2 px-3 rounded-xl bg-white hover:bg-stone-100 border border-stone-300 text-stone-900 font-semibold"
            >
              {lang === 'en' ? 'Copy text' : 'Text kopieren'}
            </button>
          </div>
          {status && <div className="text-[11px] text-emerald-700 font-medium">{status}</div>}
        </div>
      </div>
    </div>
  );
};

const LegalModal: React.FC<{
  open: boolean;
  lang: Language;
  tab: LegalTab;
  onChangeTab: (t: LegalTab) => void;
  onClose: () => void;
}> = ({ open, lang, tab, onChangeTab, onClose }) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] bg-stone-950/65 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5">
      <div className="bg-stone-50 border border-stone-300 rounded-2xl max-w-2xl w-full max-h-[88vh] shadow-2xl overflow-hidden flex flex-col">
        <div className="px-4 py-3 bg-stone-900 text-stone-50 flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-sm font-bold">
              {lang === 'en' ? 'Imprint, Privacy & Credits' : 'Impressum, Datenschutz & Quellen'}
            </h2>
            <p className="text-[11px] text-stone-300">
              {lang === 'en' ? 'Non-commercial web app — no ads, no tracking' : 'Nicht-kommerzielle Web-App ohne Werbung & ohne Tracking'}
            </p>
          </div>
          <button type="button" onClick={onClose} className="px-2 py-1 rounded hover:bg-stone-800 text-xs">
            ✕
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1 bg-stone-200/80 p-1.5 border-b border-stone-300 text-xs shrink-0">
          {(['imprint', 'privacy', 'credits'] as LegalTab[]).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => onChangeTab(k)}
              className={`py-1.5 rounded-lg font-semibold ${
                tab === k ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-700 hover:bg-white/50'
              }`}
            >
              {k === 'imprint'
                ? lang === 'en'
                  ? 'Imprint'
                  : 'Impressum'
                : k === 'privacy'
                  ? lang === 'en'
                    ? 'Privacy (GDPR)'
                    : 'Datenschutz'
                  : lang === 'en'
                    ? 'Sources & Licenses'
                    : 'Quellen & Lizenzen'}
            </button>
          ))}
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto flex-1 text-xs text-stone-700 leading-relaxed space-y-3">
          {tab === 'imprint' && (
            <>
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950">
                <strong>{lang === 'en' ? 'Non-Commercial Project:' : 'Nicht-kommerzielles Projekt:'}</strong>{' '}
                {lang === 'en'
                  ? 'Private educational and cultural map of 87 Roman sites in Germany. No ads, no affiliate links.'
                  : 'Privates Bildungs- und Kulturprojekt zu 87 römischen Sehenswürdigkeiten in Deutschland (ohne Werbung, ohne Gewinnerzielungsabsicht).'}
              </div>
              <p>
                <strong>{lang === 'en' ? 'Operator (§ 5 DDG):' : 'Angaben gemäß § 5 DDG:'}</strong>
                <br />
                [Vorname Nachname eintragen] · [Straße, PLZ Ort, Deutschland] · [kontakt@deine-domain.de]
              </p>
            </>
          )}
          {tab === 'privacy' && (
            <>
              <p>
                {lang === 'en'
                  ? 'This app uses zero analytics and zero advertising cookies. Without an account, itinerary data remains in your browser (localStorage). With a Member account, your email, visited sites, itinerary, and optional start address are synced via Firebase Auth & Cloud Firestore.'
                  : 'Diese App nutzt kein Tracking und keine Werbe-Cookies. Ohne Account bleiben Daten lokal im Browser. Mit Member-Account werden E-Mail, besuchte Orte (XP/Rang), Itinerarium und optionale Startadresse über Firebase Auth & Cloud Firestore synchronisiert.'}
              </p>
              <p>
                {lang === 'en'
                  ? 'Map tiles are loaded from Esri/OpenStreetMap (alternatively switch to Canvas mode for zero external tiles). Address searches use Photon (Komoot) / OSM Nominatim.'
                  : 'Kartenkacheln werden über Esri/OpenStreetMap geladen (alternativ steht der komplett kachelfreie Canvas-Modus bereit). Adresssuchen nutzen Photon (Komoot) bzw. OSM Nominatim.'}
              </p>
            </>
          )}
          {tab === 'credits' && (
            <ul className="list-disc pl-4 space-y-1.5">
              <li>
                <strong>OpenStreetMap &amp; Esri World Topo:</strong> &copy; OpenStreetMap contributors (ODbL), Leaflet.js (BSD-2-Clause)
              </li>
              <li>
                <strong>Geocoding:</strong> Photon (Komoot) &amp; OpenStreetMap Nominatim
              </li>
              <li>
                <strong>{lang === 'en' ? 'Site Photos:' : 'Fotos der Stätten:'}</strong> Wikimedia Commons (CC BY / CC BY-SA) –{' '}
                {lang === 'en'
                  ? 'attribution is displayed directly below each image in the detail drawer.'
                  : 'Quelle & Lizenz stehen direkt unter jedem Bild im Detail-Drawer.'}
              </li>
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// VOLLBILD MEMBER-PORTAL (8-STUFIGER CURSUS HONORUM, HOME-ADRESSE, 3-SPALTEN)
// ============================================================================
interface MemberPortalProps {
  open: boolean;
  lang: Language;
  member: MemberProfile | null;
  state: UserPersistedState;
  startCoords: { lat: number; lng: number } | null;
  onClose: () => void;
  onLoginMember: (profile: MemberProfile) => void;
  onLogout: () => void;
  onSaveHomeAddress: (addr: HomeAddress | null) => void;
  onToggleVisited: (siteId: string) => void;
  onClearVisited: () => void;
  onAddToItinerary: (siteId: string) => void;
  onOpenItinerary: () => void;
  onOpenLegal: () => void;
  onDeleteAllData: () => Promise<{ ok: boolean; msg: string }>;
}

const MemberPortalPage: React.FC<MemberPortalProps> = ({
  open,
  lang,
  member,
  state,
  startCoords,
  onClose,
  onLoginMember,
  onLogout,
  onSaveHomeAddress,
  onToggleVisited,
  onClearVisited,
  onAddToItinerary,
  onOpenItinerary,
  onOpenLegal,
  onDeleteAllData
}) => {
  const [showAuth, setShowAuth] = useState<boolean>(false);
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [nameInput, setNameInput] = useState<string>('');
  const [emailInput, setEmailInput] = useState<string>('');
  const [passInput, setPassInput] = useState<string>('');
  const [authBusy, setAuthBusy] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ msg: string; err: boolean } | null>(null);

  const [homeKind, setHomeKind] = useState<HomeKind>(state.homeAddress?.kind || 'home');
  const [homeQuery, setHomeQuery] = useState<string>(state.homeAddress?.label || '');
  const [homeSuggestions, setHomeSuggestions] = useState<GeocodeSuggestion[]>([]);
  const [pendingHome, setPendingHome] = useState<GeocodeSuggestion | null>(null);
  const [deleteArmed, setDeleteArmed] = useState<boolean>(false);
  const [deleteBusy, setDeleteBusy] = useState<boolean>(false);
  const portalScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setHomeKind(state.homeAddress?.kind || 'home');
    setHomeQuery(state.homeAddress?.label || '');
  }, [state.homeAddress]);

  if (!open) return null;

  const loggedIn = Boolean(member);
  const xp = loggedIn
    ? state.visited.reduce((acc, id) => {
        const s = SITES.find((x) => x.id === id);
        return acc + (s ? s.xp : 0);
      }, 0)
    : 0;
  const { current, next, pct } = getRankProgress(xp);

  const unvisitedSites = SITES.filter((s) => !state.visited.includes(s.id));
  const anchor =
    startCoords ||
    (state.itinerary.length > 0 ? SITES.find((x) => x.id === state.itinerary[0]) : null) ||
    SITES[0];

  const nearbyCandidates = SITES.filter((s) => !state.visited.includes(s.id))
    .map((s) => ({
      site: s,
      dist: Math.round(haversineKm(anchor.lat, anchor.lng, s.lat, s.lng))
    }))
    .sort((a, b) => a.dist - b.dist)
    .slice(0, 8);

  const openRouteXp = state.itinerary.reduce((acc, id) => {
    if (state.visited.includes(id)) return acc;
    const s = SITES.find((x) => x.id === id);
    return acc + (s ? s.xp : 0);
  }, 0);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = emailInput.trim().toLowerCase();
    if (!email || passInput.length < 6) return;

    const runLocalAuthFallback = (notice?: string) => {
      try {
        const users = JSON.parse(localStorage.getItem(STORAGE_USERS_KEY) || '{}');
        if (authTab === 'register') {
          if (users[email]) {
            setFeedback({
              msg: lang === 'en' ? 'Account already exists. Please log in.' : 'Konto existiert bereits. Bitte einloggen.',
              err: true
            });
            return;
          }
          users[email] = {
            uid: 'mem-' + Math.random().toString(36).slice(2, 10),
            name: nameInput.trim() || email.split('@')[0],
            password: passInput
          };
          localStorage.setItem(STORAGE_USERS_KEY, JSON.stringify(users));
        } else {
          if (!users[email] || users[email].password !== passInput) {
            setFeedback({
              msg: lang === 'en' ? 'Invalid email or password.' : 'E-Mail oder Passwort ungültig.',
              err: true
            });
            return;
          }
        }
        onLoginMember({
          uid: users[email].uid,
          email,
          displayName: users[email].name
        });
        setShowAuth(false);
        setPassInput('');
        setFeedback({
          msg:
            notice ||
            (lang === 'en' ? 'Signed in locally.' : 'Erfolgreich im Browser angemeldet.'),
          err: false
        });
      } catch (_err) {
        setFeedback({ msg: 'Storage error', err: true });
      }
    };

    if (isFirebaseConfigured && auth) {
      setAuthBusy(true);
      setFeedback(null);
      try {
        if (authTab === 'register') {
          const cred = await createUserWithEmailAndPassword(auth, email, passInput);
          const cleanName = nameInput.trim();
          if (cleanName) {
            await updateProfile(cred.user, { displayName: cleanName });
          }
          onLoginMember({
            uid: cred.user.uid,
            email: cred.user.email || email,
            displayName: cleanName || email.split('@')[0]
          });
        } else {
          await signInWithEmailAndPassword(auth, email, passInput);
        }
        setShowAuth(false);
        setPassInput('');
        setFeedback({
          msg: lang === 'en' ? 'Signed in with Firebase Cloud.' : 'Erfolgreich in der Firebase-Cloud angemeldet.',
          err: false
        });
      } catch (err: unknown) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code || '')
            : '';
        const message = err instanceof Error ? err.message : 'Auth error';
        const isConfigMissing =
          code.includes('auth/configuration-not-found') ||
          code.includes('auth/invalid-api-key') ||
          code.includes('auth/project-not-found') ||
          message.toLowerCase().includes('configuration-not-found');

        if (isConfigMissing) {
          runLocalAuthFallback(
            lang === 'en'
              ? 'Firebase Auth config not found in preview — signed in locally instead.'
              : 'Firebase-Auth-Konfiguration nicht gefunden (Vorschau) — lokal angemeldet.'
          );
        } else {
          setFeedback({ msg: message, err: true });
        }
      } finally {
        setAuthBusy(false);
      }
      return;
    }

    runLocalAuthFallback();
  };

  const handlePasswordReset = async () => {
    const email = emailInput.trim().toLowerCase();
    if (!email) {
      setFeedback({
        msg: lang === 'en' ? 'Please enter your email address first.' : 'Bitte zuerst oben deine E-Mail-Adresse eingeben.',
        err: true
      });
      return;
    }
    if (isFirebaseConfigured && auth) {
      try {
        await sendPasswordResetEmail(auth, email);
      } catch (_err) {
        // Neutrale Rückmeldung aus Datenschutzgründen
      }
    }
    setFeedback({
      msg:
        lang === 'en'
          ? 'If an account exists for this email, a password reset link has been sent.'
          : 'Falls ein Konto für diese E-Mail existiert, wurde ein Link zum Zurücksetzen gesendet.',
      err: false
    });
  };

  const handleHomeSearch = async () => {
    if (!loggedIn) return;
    const res = await searchGermanAddresses(homeQuery, lang);
    setHomeSuggestions(res);
  };

  const handleHomeSave = async () => {
    if (!loggedIn) return;
    let chosen = pendingHome;
    if (!chosen && homeQuery.trim()) {
      const res = await searchGermanAddresses(homeQuery.trim(), lang);
      if (res.length > 0) chosen = res[0];
    }
    if (!chosen) return;
    onSaveHomeAddress({
      label: chosen.label,
      lat: chosen.lat,
      lng: chosen.lng,
      kind: homeKind
    });
    setPendingHome(null);
    setHomeSuggestions([]);
    setFeedback({ msg: lang === 'en' ? 'Start point saved.' : 'Startpunkt gespeichert.', err: false });
  };

  const handleExportJson = () => {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            member: member || 'guest',
            xp,
            state
          },
          null,
          2
        )
      ],
      { type: 'application/json' }
    );
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'roemer-map-profil.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleConfirmDelete = async () => {
    if (deleteBusy) return;
    if (!deleteArmed) {
      setDeleteArmed(true);
      window.setTimeout(() => setDeleteArmed(false), 4000);
      return;
    }
    setDeleteArmed(false);
    setDeleteBusy(true);
    setFeedback(null);
    try {
      const res = await onDeleteAllData();
      setFeedback({ msg: res.msg, err: !res.ok });
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : lang === 'en'
            ? 'Failed to delete profile data.'
            : 'Fehler beim Löschen der Profildaten.';
      setFeedback({ msg: message, err: true });
    } finally {
      setDeleteBusy(false);
      portalScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <div ref={portalScrollRef} className="fixed inset-0 z-50 bg-[#f3efe6] flex flex-col overflow-y-auto">
      <header className="sticky top-0 z-20 bg-stone-900 text-stone-50 border-b border-stone-700 shadow-md px-4 sm:px-8 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-600 text-stone-100 text-xs sm:text-sm font-semibold transition"
          >
            {lang === 'en' ? '← Back to Germany Map' : '← Zurück zur Deutschlandkarte'}
          </button>
          <div className="hidden sm:block border-l border-stone-700 pl-3">
            <h1 className="text-sm sm:text-base font-bold leading-tight">
              {lang === 'en' ? 'Profile & Roman Career' : 'Profil & Römische Laufbahn'}
            </h1>
            <p className="text-[11px] text-stone-400">
              {lang === 'en'
                ? 'Earn XP at historical sites — from Foot Soldier to Consul'
                : 'Sammle XP an historischen Stätten – vom Fußsoldaten bis zum Konsul'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 text-[11px] font-semibold">
            {loggedIn ? 'Member' : lang === 'en' ? 'Guest' : 'Gast'}
          </span>
          {!loggedIn ? (
            <button
              type="button"
              onClick={() => {
                setShowAuth(true);
                setFeedback(null);
              }}
              className="px-3 py-2 rounded-xl bg-amber-700 hover:bg-amber-600 text-white text-xs font-semibold transition"
            >
              {lang === 'en' ? 'Login / Register' : 'Login / Registrieren'}
            </button>
          ) : (
            <button
              type="button"
              onClick={onLogout}
              className="px-3 py-2 rounded-xl bg-stone-700 hover:bg-stone-600 text-stone-100 text-xs font-semibold transition"
            >
              Logout
            </button>
          )}
        </div>
      </header>

      <main className="max-w-6xl w-full mx-auto px-4 sm:px-8 py-6 space-y-6 flex-1">
        {feedback && (
          <div
            className={`px-4 py-2.5 rounded-xl border text-xs font-medium ${
              feedback.err
                ? 'border-red-300 bg-red-50 text-red-900'
                : 'border-emerald-300 bg-emerald-50 text-emerald-900'
            }`}
          >
            {feedback.msg}
          </div>
        )}

        {showAuth ? (
          <section className="bg-white border border-stone-300 rounded-2xl p-5 shadow-md max-w-md mx-auto space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-stone-900">
                  {isFirebaseConfigured
                    ? lang === 'en'
                      ? 'Member Account & Cloud Sync'
                      : 'Member-Konto & Cloud-Sync'
                    : lang === 'en'
                      ? 'Local Member Account'
                      : 'Lokales Member-Konto'}
                </h2>
                <p className="text-[11px] text-stone-500">
                  {isFirebaseConfigured
                    ? lang === 'en'
                      ? 'Syncs XP, rank, visited sites & itinerary via Firebase'
                      : 'Synchronisiert XP, Rang, besuchte Orte & Route über Firebase'
                    : lang === 'en'
                      ? 'Stored locally in your browser'
                      : 'Speichert XP, Rang & Home-Adresse lokal im Browser'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAuth(false)}
                className="text-xs text-amber-800 hover:underline font-semibold"
              >
                {lang === 'en' ? 'Close ✕' : 'Schließen ✕'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 bg-stone-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setAuthTab('login')}
                className={`py-1.5 rounded-lg text-xs font-semibold ${
                  authTab === 'login' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-700'
                }`}
              >
                Login
              </button>
              <button
                type="button"
                onClick={() => setAuthTab('register')}
                className={`py-1.5 rounded-lg text-xs font-semibold ${
                  authTab === 'register' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-700'
                }`}
              >
                {lang === 'en' ? 'Register' : 'Registrieren'}
              </button>
            </div>

            <form onSubmit={handleAuthSubmit} className="space-y-3 text-xs">
              {authTab === 'register' && (
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Name</label>
                  <input
                    type="text"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    placeholder="z. B. Lucius"
                    className="w-full border border-stone-300 rounded-xl px-3 py-2 bg-stone-50"
                  />
                </div>
              )}
              <div>
                <label className="block font-semibold text-stone-700 mb-1">E-Mail</label>
                <input
                  type="email"
                  required
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="name@beispiel.de"
                  className="w-full border border-stone-300 rounded-xl px-3 py-2 bg-stone-50"
                />
              </div>
              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  {lang === 'en' ? 'Password' : 'Passwort'}
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={passInput}
                  onChange={(e) => setPassInput(e.target.value)}
                  placeholder="Min. 6 Zeichen"
                  className="w-full border border-stone-300 rounded-xl px-3 py-2 bg-stone-50"
                />
              </div>
              <button
                type="submit"
                disabled={authBusy}
                className="w-full py-2.5 rounded-xl bg-amber-700 hover:bg-amber-600 disabled:opacity-60 text-white font-semibold"
              >
                {authBusy
                  ? lang === 'en'
                    ? 'Please wait...'
                    : 'Bitte warten...'
                  : authTab === 'register'
                    ? lang === 'en'
                      ? 'Create account'
                      : 'Konto erstellen'
                    : lang === 'en'
                      ? 'Log in'
                      : 'Einloggen'}
              </button>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-stone-200" />
                <span className="mx-3 text-[11px] text-stone-400">
                  {lang === 'en' ? 'or' : 'oder'}
                </span>
                <div className="flex-grow border-t border-stone-200" />
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={async () => {
                    if (!auth || !googleProvider) {
                      setFeedback({
                        msg:
                          lang === 'en'
                            ? 'Firebase is not configured yet (check VITE_FIREBASE_* environment variables).'
                            : 'Firebase ist noch nicht konfiguriert (bitte VITE_FIREBASE_* Umgebungsvariablen prüfen).',
                        err: true
                      });
                      return;
                    }
                    setAuthBusy(true);
                    setFeedback(null);
                    try {
                      const cred = await signInWithPopup(auth, googleProvider);
                      onLoginMember({
                        uid: cred.user.uid,
                        email: cred.user.email || '',
                        displayName:
                          cred.user.displayName ||
                          (cred.user.email ? cred.user.email.split('@')[0] : 'Google Member')
                      });
                      setShowAuth(false);
                      setFeedback({
                        msg:
                          lang === 'en'
                            ? 'Signed in with Google.'
                            : 'Erfolgreich mit Google angemeldet.',
                        err: false
                      });
                    } catch (err: unknown) {
                      const code =
                        typeof err === 'object' && err !== null && 'code' in err
                          ? String((err as { code?: unknown }).code || '')
                          : '';
                      if (code === 'auth/popup-closed-by-user') {
                        setFeedback({
                          msg:
                            lang === 'en'
                              ? 'Google sign-in popup was closed.'
                              : 'Google-Anmeldefenster wurde geschlossen.',
                          err: true
                        });
                      } else if (code === 'auth/unauthorized-domain') {
                        setFeedback({
                          msg:
                            lang === 'en'
                              ? 'This domain is not authorized in Firebase Authentication.'
                              : 'Diese Domain ist in Firebase Authentication noch nicht freigegeben.',
                          err: true
                        });
                      } else {
                        const message = err instanceof Error ? err.message : 'Google sign-in failed';
                        setFeedback({ msg: message, err: true });
                      }
                    } finally {
                      setAuthBusy(false);
                    }
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-stone-50 active:bg-stone-100 border border-[#dadce0] text-[#3c4043] font-medium text-xs shadow-sm flex items-center justify-center gap-2.5 transition disabled:opacity-60"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.5-1.14 2.77-2.4 3.62v3.01h3.88c2.27-2.09 3.54-5.17 3.54-8.48z" />
                    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.01c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.26v3.11C3.23 21.3 7.31 24 12 24z" />
                    <path fill="#FBBC05" d="M5.28 14.28c-.24-.72-.38-1.49-.38-2.28s.14-1.56.38-2.28V6.61H1.26A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.26 5.39l4.02-3.11z" />
                    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.23 2.7 1.26 6.61l4.02 3.11c.95-2.85 3.6-4.97 6.72-4.97z" />
                  </svg>
                  <span>
                    {lang === 'en' ? 'Continue with Google' : 'Mit Google anmelden'}
                  </span>
                </button>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handlePasswordReset}
                    className="text-[11px] text-stone-500 hover:text-amber-800 hover:underline"
                  >
                    {lang === 'en' ? 'Forgot password?' : 'Passwort vergessen?'}
                  </button>
                </div>
              </div>
            </form>
          </section>
        ) : (
          <div className="space-y-6">
            {/* Hero: Cursus Honorum */}
            <section className="bg-stone-900 text-stone-50 rounded-2xl p-5 sm:p-6 shadow-lg border border-stone-700/80 space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-start sm:items-center gap-4">
                  <div className="w-16 h-16 rounded-2xl bg-emerald-950/90 border border-emerald-400/60 flex items-center justify-center text-3xl shadow-[0_0_20px_rgba(16,185,129,0.3)] shrink-0">
                    {loggedIn ? current.icon : '🔒'}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/40 font-bold">
                        {loggedIn
                          ? `${lang === 'en' ? 'LEVEL' : 'STUFE'} ${current.level} / ${ROMAN_RANKS.length}`
                          : lang === 'en'
                            ? 'Locked · No Account'
                            : 'Gesperrt · Kein Account'}
                      </span>
                      <span className="text-stone-400">
                        {lang === 'en' ? 'Profile:' : 'Profil:'}{' '}
                        <strong className="text-stone-200">
                          {loggedIn ? member!.displayName : lang === 'en' ? 'Guest' : 'Gast'}
                        </strong>
                      </span>
                    </div>
                    <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight mt-1">
                      {loggedIn
                        ? `${lang === 'en' ? current.titleEn : current.title} (${current.latin})`
                        : lang === 'en'
                          ? 'No Rank (Account required)'
                          : 'Kein Rang (Account erforderlich)'}
                    </h2>
                    <p className="text-xs text-stone-300 mt-0.5">
                      {loggedIn
                        ? lang === 'en'
                          ? current.descEn
                          : current.desc
                        : lang === 'en'
                          ? 'Without a member account, no XP is earned and ranks stay locked.'
                          : 'Ohne Member-Account werden keine XP gesammelt und keine Stufen freigeschaltet.'}
                    </p>
                    <p className="text-[11px] text-stone-400 mt-1">
                      {loggedIn ? `${member!.email} · ID: ${member!.uid}` : lang === 'en' ? 'Not signed in' : 'Nicht eingeloggt'}
                    </p>
                  </div>
                </div>

                <div className="bg-stone-950/70 border border-stone-700/80 rounded-2xl p-4 min-w-[260px] space-y-2">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-[10px] uppercase tracking-wider text-stone-400 font-semibold">
                      {lang === 'en' ? 'Experience Earned' : 'Gesammelte Erfahrung'}
                    </span>
                    <span className="text-[11px] text-amber-300 font-semibold">
                      {!loggedIn
                        ? lang === 'en'
                          ? 'Login required'
                          : 'Login erforderlich'
                        : next
                          ? `${lang === 'en' ? next.titleEn : next.title} (${next.minXp} XP)`
                          : lang === 'en'
                            ? 'Max rank!'
                            : 'Höchster Rang!'}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between">
                    <span className="text-2xl font-black text-emerald-400">{xp} XP</span>
                    <span className="text-xs text-stone-300">
                      <strong>
                        {state.visited.length} / {SITES.length}
                      </strong>{' '}
                      {lang === 'en' ? 'Sites' : 'Orte'}
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-stone-800 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-emerald-500 to-amber-400 transition-all duration-300"
                      style={{ width: `${loggedIn ? pct : 0}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="text-[11px] text-stone-400">
                      {!loggedIn
                        ? lang === 'en'
                          ? 'Sign in to earn XP'
                          : 'XP-Sammlung erst mit Account aktiv'
                        : next
                          ? lang === 'en'
                            ? `${Math.max(0, next.minXp - xp)} XP to ${next.titleEn}`
                            : `Noch ${Math.max(0, next.minXp - xp)} XP bis ${next.title}`
                          : lang === 'en'
                            ? 'Highest rank achieved!'
                            : 'Höchster Rang erreicht!'}
                    </span>
                    {!loggedIn && (
                      <button
                        type="button"
                        onClick={() => setShowAuth(true)}
                        className="text-[11px] px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold shrink-0"
                      >
                        {lang === 'en' ? 'Sign in' : 'Einloggen'}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <div className="text-[11px] uppercase tracking-wider text-stone-400 font-semibold mb-2">
                  {lang === 'en' ? '8-Step Career (Cursus Honorum)' : '8-stufige Laufbahn (Cursus Honorum)'}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
                  {ROMAN_RANKS.map((r) => {
                    const unlocked = loggedIn && xp >= r.minXp;
                    const isCur = loggedIn && current.level === r.level;
                    return (
                      <div
                        key={r.level}
                        className={`rounded-xl p-2 border text-center transition ${
                          isCur
                            ? 'bg-emerald-950/90 border-emerald-400 text-white shadow'
                            : unlocked
                              ? 'bg-stone-800/90 border-amber-400/50 text-stone-100'
                              : 'bg-stone-950/50 border-stone-800 text-stone-500 opacity-70'
                        }`}
                      >
                        <div className="text-lg leading-none">{loggedIn ? r.icon : '🔒'}</div>
                        <div className="text-[11px] font-bold mt-1 truncate">
                          {lang === 'en' ? r.titleEn : r.title}
                        </div>
                        <div className="text-[10px] text-stone-400">{r.minXp} XP</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Home- / Hoteladresse */}
            <section className="bg-white border border-stone-300 rounded-2xl p-5 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-stone-900">
                    {lang === 'en' ? 'Home or Hotel Address (Start Point)' : 'Home- oder Hoteladresse (Startpunkt)'}
                  </h2>
                  <p className="text-xs text-stone-500">
                    {lang === 'en'
                      ? 'Members only — highlighted as a blue diamond on the map.'
                      : 'Nur für angemeldete Member — wird als blaue Raute auf der Karte hervorgehoben.'}
                  </p>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                    loggedIn
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                      : 'bg-stone-100 text-stone-600 border-stone-300'
                  }`}
                >
                  {loggedIn
                    ? lang === 'en'
                      ? '✓ Active for Member'
                      : '✓ Aktiv für Member'
                    : lang === 'en'
                      ? '🔒 Member login required'
                      : '🔒 Nur mit Member-Login'}
                </span>
              </div>

              {!loggedIn && (
                <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5 text-xs text-amber-900">
                  <span>
                    {lang === 'en'
                      ? 'Log in with a Member account to save your Home or Hotel address.'
                      : 'Melde dich mit einem Member-Account an, um deine Home- oder Hoteladresse zu speichern.'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAuth(true)}
                    className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-600 text-white font-semibold"
                  >
                    {lang === 'en' ? 'Log in now' : 'Jetzt einloggen'}
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-12 gap-2 relative">
                <select
                  disabled={!loggedIn}
                  value={homeKind}
                  onChange={(e) => setHomeKind(e.target.value as HomeKind)}
                  className="md:col-span-3 text-xs border border-stone-300 rounded-xl px-3 py-2 bg-stone-50 disabled:opacity-50"
                >
                  <option value="home">{lang === 'en' ? 'Home Address' : 'Home-Adresse'}</option>
                  <option value="hotel">{lang === 'en' ? 'Hotel Address' : 'Hoteladresse'}</option>
                </select>
                <div className="md:col-span-6 relative">
                  <input
                    type="text"
                    disabled={!loggedIn}
                    value={homeQuery}
                    onChange={(e) => setHomeQuery(e.target.value)}
                    placeholder={lang === 'en' ? 'Enter address or city in Germany...' : 'Adresse oder Stadt in Deutschland eingeben...'}
                    className="w-full text-xs border border-stone-300 rounded-xl px-3 py-2 bg-stone-50 disabled:opacity-50"
                  />
                  {homeSuggestions.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-stone-300 rounded-xl shadow-lg z-30 max-h-44 overflow-y-auto">
                      {homeSuggestions.map((s, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setPendingHome(s);
                            setHomeQuery(s.label);
                            setHomeSuggestions([]);
                          }}
                          className="w-full text-left px-3 py-2 text-xs hover:bg-stone-100 border-b last:border-b-0 border-stone-200"
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="md:col-span-3 flex gap-1.5">
                  <button
                    type="button"
                    disabled={!loggedIn}
                    onClick={handleHomeSearch}
                    className="flex-1 text-xs px-2.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-white font-semibold disabled:opacity-50"
                  >
                    {lang === 'en' ? 'Search' : 'Suchen'}
                  </button>
                  <button
                    type="button"
                    disabled={!loggedIn}
                    onClick={handleHomeSave}
                    className="flex-1 text-xs px-2.5 py-2 rounded-xl bg-blue-700 hover:bg-blue-600 text-white font-semibold disabled:opacity-50"
                  >
                    {lang === 'en' ? 'Save' : 'Speichern'}
                  </button>
                  <button
                    type="button"
                    disabled={!loggedIn}
                    onClick={() => onSaveHomeAddress(null)}
                    className="text-xs px-2.5 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-semibold disabled:opacity-50"
                  >
                    ✕
                  </button>
                </div>
              </div>

              <div className="text-xs text-stone-600 bg-stone-50 border border-stone-200 rounded-xl px-3 py-2">
                {loggedIn && state.homeAddress
                  ? `${lang === 'en' ? 'Active start' : 'Aktiver Startpunkt'} (${state.homeAddress.kind === 'hotel' ? 'Hotel' : 'Home'}): ${state.homeAddress.label}`
                  : lang === 'en'
                    ? 'No start point saved yet.'
                    : 'Noch kein Startpunkt gespeichert.'}
              </div>
            </section>

            {/* 3-Spalten-Dashboard */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* 1. Besuchte Orte */}
              <section className="bg-white border border-stone-300 rounded-2xl p-4 shadow-sm flex flex-col">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm font-bold text-stone-900 flex items-center gap-1.5">
                    <LaurelBadge size={18} />
                    <span>
                      {lang === 'en' ? '1. Visited Sites' : '1. Besuchte Orte'} ({state.visited.length})
                    </span>
                  </h3>
                  <button type="button" onClick={onClearVisited} className="text-[11px] text-red-700 hover:underline">
                    {lang === 'en' ? 'Reset' : 'Zurücksetzen'}
                  </button>
                </div>
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) onToggleVisited(e.target.value);
                  }}
                  className="w-full text-xs border border-stone-300 rounded-xl px-2.5 py-1.5 bg-stone-50 mb-2.5"
                >
                  <option value="">
                    {lang === 'en' ? '+ Check off a visited site...' : '+ Besuchten Ort abhaken...'}
                  </option>
                  {unvisitedSites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.city}) · +{s.xp} XP
                    </option>
                  ))}
                </select>
                <div className="space-y-2 max-h-80 overflow-y-auto flex-1">
                  {state.visited.length === 0 ? (
                    <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 text-xs text-stone-500">
                      {lang === 'en' ? 'No sites marked as visited yet.' : 'Noch keine Orte als besucht markiert.'}
                    </div>
                  ) : (
                    state.visited.map((id) => {
                      const s = SITES.find((x) => x.id === id);
                      if (!s) return null;
                      return (
                        <div
                          key={s.id}
                          className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-stone-900 flex items-center gap-1.5 truncate">
                              <LaurelBadge size={16} />
                              <span className="truncate">{s.name}</span>
                            </div>
                            <div className="text-[11px] text-stone-500">
                              {s.city} · {loggedIn ? `+${s.xp} XP` : '0 XP'}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onToggleVisited(s.id)}
                            className="text-[11px] text-red-700 hover:underline shrink-0"
                          >
                            ✕
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </section>

              {/* 2. Orte in der Umgebung */}
              <section className="bg-white border border-stone-300 rounded-2xl p-4 shadow-sm flex flex-col">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm font-bold text-stone-900">
                    {lang === 'en' ? '2. Nearby Suggestions' : '2. Orte in der Umgebung'}
                  </h3>
                </div>
                <div className="space-y-2 max-h-80 overflow-y-auto flex-1">
                  {nearbyCandidates.map(({ site, dist }) => {
                    const inItin = state.itinerary.includes(site.id);
                    return (
                      <div
                        key={site.id}
                        className="p-2.5 rounded-xl bg-stone-50 border border-stone-200 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-stone-900 truncate">{site.name}</div>
                          <div className="text-[11px] text-stone-500">
                            {site.city} · ~{dist} km · +{site.xp} XP
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onAddToItinerary(site.id)}
                          className={`px-2 py-1 rounded-lg text-[11px] font-semibold shrink-0 ${
                            inItin ? 'bg-stone-200 text-stone-600' : 'bg-amber-700 hover:bg-amber-600 text-white'
                          }`}
                        >
                          {inItin ? '✓' : '+ Route'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* 3. Mein Itinerarium */}
              <section className="bg-white border border-stone-300 rounded-2xl p-4 shadow-sm flex flex-col">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm font-bold text-stone-900">
                    {lang === 'en' ? '3. My Itinerary' : '3. Mein Itinerarium'} ({state.itinerary.length})
                  </h3>
                  <span className="text-[11px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full">
                    +{openRouteXp} XP
                  </span>
                </div>
                <div className="space-y-2 max-h-80 overflow-y-auto flex-1">
                  {state.itinerary.length === 0 ? (
                    <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 text-xs text-stone-500">
                      {lang === 'en' ? 'No stops planned yet.' : 'Noch keine Stopps geplant.'}
                    </div>
                  ) : (
                    state.itinerary.map((id, idx) => {
                      const s = SITES.find((x) => x.id === id);
                      if (!s) return null;
                      return (
                        <div
                          key={s.id}
                          className="p-2.5 rounded-xl bg-stone-50 border border-stone-200 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-stone-900 truncate flex items-center gap-1.5">
                              <span className="text-amber-800">{idx + 1}.</span>
                              <span className="truncate">{s.name}</span>
                              {state.visited.includes(s.id) && <LaurelBadge size={15} />}
                            </div>
                            <div className="text-[11px] text-stone-500">
                              {s.city} · {s.isFree ? (lang === 'en' ? 'Free' : 'Kostenfrei') : `~${s.priceEur} €`}
                            </div>
                          </div>
                          <span className="text-[11px] font-semibold text-amber-800 shrink-0">+{s.xp} XP</span>
                        </div>
                      );
                    })
                  )}
                </div>
                <div className="mt-3 pt-2.5 border-t border-stone-200 flex items-center justify-between text-[11px]">
                  <span className="text-stone-500">
                    {isFirebaseConfigured
                      ? loggedIn
                        ? lang === 'en'
                          ? 'Firebase Cloud sync active'
                          : 'Firebase Cloud-Sync aktiv'
                        : lang === 'en'
                          ? 'Guest mode (no XP)'
                          : 'Gast-Modus (keine XP)'
                      : lang === 'en'
                        ? 'Saved locally (no DB)'
                        : 'Lokal gespeichert (ohne DB)'}
                  </span>
                  <button
                    type="button"
                    onClick={onOpenItinerary}
                    className="px-3 py-1 rounded-lg bg-amber-700 hover:bg-amber-600 text-white font-semibold"
                  >
                    {lang === 'en' ? 'Route planner ↗' : 'Routenplaner ↗'}
                  </button>
                </div>
              </section>
            </div>

            {/* Footer */}
            <footer className="bg-white border border-stone-300 rounded-2xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs text-stone-600">
              <div>
                <span className="font-medium text-stone-700">
                  {lang === 'en'
                    ? 'Non-commercial React + TypeScript project (87 static sites)'
                    : 'Nicht-kommerzielles React + TypeScript-Projekt (87 statische Spots)'}
                </span>
                <span className="mx-1.5 text-stone-300">·</span>
                <button type="button" onClick={onOpenLegal} className="text-amber-800 hover:underline font-semibold">
                  {lang === 'en' ? 'Imprint, Privacy & Licenses' : 'Impressum, Datenschutz & Lizenzen'}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 border border-stone-300 text-stone-800 font-semibold"
                >
                  {lang === 'en' ? 'Export data (JSON)' : 'Daten exportieren (JSON)'}
                </button>
                <button
                  type="button"
                  disabled={deleteBusy}
                  onClick={handleConfirmDelete}
                  className="px-3 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-red-800 font-semibold disabled:opacity-60"
                >
                  {deleteBusy
                    ? lang === 'en'
                      ? 'Deleting...'
                      : 'Wird gelöscht...'
                    : deleteArmed
                      ? lang === 'en'
                        ? 'Confirm delete? Click again'
                        : 'Wirklich löschen? Erneut klicken'
                      : lang === 'en'
                        ? 'Delete profile data'
                        : 'Profil-Daten löschen'}
                </button>
              </div>
            </footer>
          </div>
        )}
      </main>
    </div>
  );
};

// ============================================================================
// HAUPTKOMPONENTE: App (Default Export)
// ============================================================================
export default function App() {
  const leafletReady = useLeafletLoader();

  const [lang, setLang] = useState<Language>(() => {
    try {
      return localStorage.getItem(STORAGE_LANG_KEY) === 'en' ? 'en' : 'de';
    } catch (_err) {
      return 'de';
    }
  });
  const [mapMode, setMapMode] = useState<MapMode>('leaflet');
  const [showLimes, setShowLimes] = useState<boolean>(true);
  const [onlyItinerary, setOnlyItinerary] = useState<boolean>(false);
  const [legendExpanded, setLegendExpanded] = useState<boolean>(true);
  const [filters, setFilters] = useState<FilterState>({
    search: '',
    region: 'all',
    price: 'all',
    category: 'all'
  });

  const [member, setMember] = useState<MemberProfile | null>(() => readInitialMember());
  const [persistedState, setPersistedState] = useState<UserPersistedState>(() => readInitialState());
  const [selectedSiteId, setSelectedSiteId] = useState<string | null>(null);
  const [itineraryOpen, setItineraryOpen] = useState<boolean>(false);
  const [profileOpen, setProfileOpen] = useState<boolean>(false);
  const [shareOpen, setShareOpen] = useState<boolean>(false);
  const [legalOpen, setLegalOpen] = useState<boolean>(false);
  const [legalTab, setLegalTab] = useState<LegalTab>('imprint');
  const [aiNote, setAiNote] = useState<string | null>(null);

  const cloudReadyRef = useRef<boolean>(false);
  const skipNextCloudWriteRef = useRef<boolean>(false);

  // Firebase Auth-Listener & Echtzeit-Firestore-Sync (users/{uid})
  useEffect(() => {
    if (!isFirebaseConfigured || !auth || !db) return undefined;
    const activeAuth = auth;
    const activeDb = db;

    let unsubscribeSnapshot: (() => void) | null = null;

    const unsubscribeAuth = onAuthStateChanged(activeAuth, (firebaseUser) => {
      if (unsubscribeSnapshot) {
        unsubscribeSnapshot();
        unsubscribeSnapshot = null;
      }

      if (firebaseUser) {
        setMember({
          uid: firebaseUser.uid,
          email: firebaseUser.email || '',
          displayName: firebaseUser.displayName || (firebaseUser.email ? firebaseUser.email.split('@')[0] : 'Member')
        });

        cloudReadyRef.current = false;
        const userDocRef = doc(activeDb, 'users', firebaseUser.uid);
        unsubscribeSnapshot = onSnapshot(
          userDocRef,
          (snap) => {
            if (snap.exists()) {
              skipNextCloudWriteRef.current = true;
              setPersistedState(sanitizePersistedState(snap.data()));
            }
            cloudReadyRef.current = true;
          },
          () => {
            cloudReadyRef.current = true;
          }
        );
      } else {
        cloudReadyRef.current = false;
        setMember(null);
        setPersistedState(createEmptyState());
      }
    });

    return () => {
      unsubscribeAuth();
      if (unsubscribeSnapshot) unsubscribeSnapshot();
    };
  }, []);

  // Zustand speichern: in Cloud Firestore (wenn Firebase konfiguriert & eingeloggt) oder lokal
  useEffect(() => {
    if (isFirebaseConfigured) {
      if (!member || !db || !cloudReadyRef.current) return;
      if (skipNextCloudWriteRef.current) {
        skipNextCloudWriteRef.current = false;
        return;
      }
      const userDocRef = doc(db, 'users', member.uid);
      setDoc(
        userDocRef,
        {
          ...persistedState,
          updatedAt: serverTimestamp()
        },
        { merge: true }
      ).catch(() => {
        // Offline-/Berechtigungsfehler still abfangen
      });
      return;
    }

    try {
      localStorage.setItem(STORAGE_STATE_KEY, JSON.stringify(persistedState));
    } catch (_err) {
      // Ignorieren
    }
  }, [persistedState, member]);

  useEffect(() => {
    if (isFirebaseConfigured) return;
    try {
      localStorage.setItem(STORAGE_MEMBER_KEY, member ? JSON.stringify(member) : 'null');
    } catch (_err) {
      // Ignorieren
    }
  }, [member]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_LANG_KEY, lang);
    } catch (_err) {
      // Ignorieren
    }
    document.documentElement.lang = lang;
  }, [lang]);

  const homeMarker = useMemo<HomeAddress | null>(() => {
    if (!member || !persistedState.homeAddress) return null;
    return persistedState.homeAddress;
  }, [member, persistedState.homeAddress]);

  const startCoords = useMemo<{ lat: number; lng: number } | null>(() => {
    if (persistedState.startType === 'spot') {
      const sp = SITES.find((s) => s.id === persistedState.startSpotId);
      return sp ? { lat: sp.lat, lng: sp.lng } : null;
    }
    if (persistedState.startType === 'address') {
      return homeMarker ? { lat: homeMarker.lat, lng: homeMarker.lng } : null;
    }
    return null;
  }, [persistedState.startType, persistedState.startSpotId, homeMarker]);

  const filteredSites = useMemo<RomanSite[]>(() => {
    if (onlyItinerary) {
      const itinSet = new Set(persistedState.itinerary);
      return SITES.filter((s) => itinSet.has(s.id));
    }
    const q = filters.search.trim().toLowerCase();
    return SITES.filter((s) => {
      if (filters.region !== 'all' && s.region !== filters.region) return false;
      if (filters.price === 'free' && !s.isFree) return false;
      if (filters.price === 'paid' && s.isFree) return false;
      if (filters.category !== 'all' && s.category !== filters.category) return false;
      if (q) {
        const hay = `${s.name} ${s.city} ${s.region} ${s.category} ${s.description} ${s.descriptionEn}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [filters, onlyItinerary, persistedState.itinerary]);

  const selectedSite = useMemo<RomanSite | null>(
    () => (selectedSiteId ? SITES.find((s) => s.id === selectedSiteId) || null : null),
    [selectedSiteId]
  );

  const memberXp = useMemo<number>(() => {
    if (!member) return 0;
    return persistedState.visited.reduce((sum, id) => {
      const s = SITES.find((x) => x.id === id);
      return sum + (s ? s.xp : 0);
    }, 0);
  }, [member, persistedState.visited]);

  const rankInfo = useMemo(() => getRankProgress(memberXp), [memberXp]);

  const handleForceCanvas = useCallback(() => setMapMode('canvas'), []);

  const handleSelectSite = useCallback((siteId: string) => {
    setItineraryOpen(false);
    setSelectedSiteId(siteId);
  }, []);

  const handleToggleItinerary = (siteId: string) => {
    setPersistedState((prev) => ({
      ...prev,
      itinerary: prev.itinerary.includes(siteId)
        ? prev.itinerary.filter((id) => id !== siteId)
        : [...prev.itinerary, siteId]
    }));
    setAiNote(null);
  };

  const handleAddToItinerary = (siteId: string) => {
    setPersistedState((prev) =>
      prev.itinerary.includes(siteId) ? prev : { ...prev, itinerary: [...prev.itinerary, siteId] }
    );
    setAiNote(null);
  };

  const handleToggleVisited = (siteId: string) => {
    setPersistedState((prev) => ({
      ...prev,
      visited: prev.visited.includes(siteId)
        ? prev.visited.filter((id) => id !== siteId)
        : [...prev.visited, siteId]
    }));
  };

  const handleOptimize = () => {
    setPersistedState((prev) => {
      const optimized = optimizeItineraryIds(prev.itinerary, startCoords);
      const km = calcTotalKm(optimized, startCoords);
      setAiNote(
        lang === 'en'
          ? `Shortest route computed (${km} km)`
          : `Kürzeste Route berechnet (${km} km)`
      );
      return { ...prev, itinerary: optimized };
    });
  };

  const handleMoveStop = (idx: number, dir: -1 | 1) => {
    setPersistedState((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.itinerary.length) return prev;
      const next = [...prev.itinerary];
      [next[idx], next[target]] = [next[target], next[idx]];
      return { ...prev, itinerary: next };
    });
    setAiNote(null);
  };

  const handleRemoveStop = (siteId: string) => {
    setPersistedState((prev) => ({
      ...prev,
      itinerary: prev.itinerary.filter((id) => id !== siteId)
    }));
    setAiNote(null);
  };

  const handleLogout = async () => {
    if (isFirebaseConfigured && auth) {
      try {
        await signOut(auth);
      } catch (_err) {
        // Ignorieren
      }
    }
    setMember(null);
    setPersistedState(createEmptyState());
    setAiNote(null);
  };

  const handleDeleteAllData = async (): Promise<{ ok: boolean; msg: string }> => {
    let deleteError: string | null = null;
    let requiresRecentLogin = false;

    if (isFirebaseConfigured && auth && db && member) {
      try {
        await deleteDoc(doc(db, 'users', member.uid));
      } catch (err: unknown) {
        deleteError =
          err instanceof Error
            ? err.message
            : lang === 'en'
              ? 'Could not delete cloud profile data.'
              : 'Cloud-Profildaten konnten nicht gelöscht werden.';
      }

      if (auth.currentUser) {
        try {
          await deleteUser(auth.currentUser);
        } catch (err: unknown) {
          const code =
            typeof err === 'object' && err !== null && 'code' in err
              ? String((err as { code?: unknown }).code || '')
              : '';
          if (code === 'auth/requires-recent-login') {
            requiresRecentLogin = true;
          } else {
            deleteError =
              err instanceof Error
                ? err.message
                : lang === 'en'
                  ? 'Could not delete Firebase login account.'
                  : 'Firebase-Login-Konto konnte nicht gelöscht werden.';
          }
        }
      }
    }

    try {
      localStorage.removeItem(STORAGE_STATE_KEY);
      localStorage.removeItem(STORAGE_MEMBER_KEY);
      localStorage.removeItem(STORAGE_USERS_KEY);
    } catch (_err) {
      // Ignorieren
    }

    if (requiresRecentLogin) {
      await handleLogout();
      return {
        ok: false,
        msg:
          lang === 'en'
            ? 'Profile data was removed, but deleting your login account requires a recent sign-in. Please log in again and retry.'
            : 'Profildaten wurden entfernt, aber für die endgültige Löschung des Login-Kontos ist eine frische Anmeldung nötig. Bitte erneut einloggen und wiederholen.'
      };
    }

    if (deleteError) {
      return {
        ok: false,
        msg:
          lang === 'en'
            ? `Error while deleting profile: ${deleteError}`
            : `Fehler beim Löschen des Profils: ${deleteError}`
      };
    }

    await handleLogout();
    return {
      ok: true,
      msg:
        lang === 'en'
          ? 'Profile and all saved data were successfully deleted.'
          : 'Profil und alle gespeicherten Daten wurden erfolgreich gelöscht.'
    };
  };

  return (
      <div className="relative w-screen h-screen overflow-hidden bg-[#e9e2d3] text-stone-900 select-none">
        <style>{`
          .leaflet-container { background: #e9e2d3; font-family: inherit; }
          .roman-pin-wrap { position: relative; width: 34px; height: 34px; display: flex; align-items: center; justify-content: center; }
          .roman-pin { width: 30px; height: 30px; border-radius: 9999px; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 12px; color: #fff; border: 2.5px solid #fff; box-shadow: 0 3px 10px rgba(0,0,0,0.35); cursor: pointer; transition: transform 0.14s ease; }
          .roman-pin.free { background: #15803d; }
          .roman-pin.paid { background: #991b1b; }
          .roman-pin.in-itinerary { background: #eab308; color: #1c1917; border-color: #ffffff; }
          .roman-pin.selected { transform: scale(1.22); box-shadow: 0 0 0 4px rgba(28,25,23,0.45), 0 4px 12px rgba(0,0,0,0.4); }
          .roman-pin.is-visited { box-shadow: 0 0 0 3px rgba(16,185,129,0.45), 0 0 12px rgba(16,185,129,0.75), 0 3px 10px rgba(0,0,0,0.35); }
          .cluster-pin { min-width: 36px; height: 36px; padding: 0 7px; border-radius: 9999px; background: linear-gradient(135deg, #b91c1c, #7f1d1d); color: #fff; border: 3px solid #fff; box-shadow: 0 0 0 4px rgba(153,27,27,0.28), 0 4px 12px rgba(0,0,0,0.38); display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 13px; cursor: pointer; transition: transform 0.14s ease; }
          .cluster-pin:hover { transform: scale(1.12); }
          .visited-escudo { display: inline-flex; align-items: center; justify-content: center; border-radius: 9999px; background: radial-gradient(circle at 30% 30%, #10b981, #047857 70%, #064e3b 100%); color: #fef08a; border: 1.5px solid #a7f3d0; box-shadow: 0 0 10px rgba(16,185,129,0.9), 0 0 4px rgba(52,211,153,0.95); flex-shrink: 0; }
          .visited-escudo-pin { position: absolute; top: -6px; right: -7px; width: 19px; height: 19px; z-index: 10; }
          .home-pin-wrap { position: relative; width: 48px; height: 48px; display: flex; align-items: center; justify-content: center; }
          .home-pin-halo { position: absolute; inset: 2px; border-radius: 9999px; border: 3px solid rgba(29,78,216,0.72); background: rgba(59,130,246,0.16); animation: homePulse 2.1s ease-out infinite; pointer-events: none; }
          .home-pin-diamond { position: relative; z-index: 2; width: 30px; height: 30px; transform: rotate(45deg); border-radius: 7px; background: linear-gradient(135deg, #2563eb, #1e3a8a); border: 2.5px solid #ffffff; box-shadow: 0 5px 15px rgba(30,58,138,0.55); display: flex; align-items: center; justify-content: center; }
          .home-pin-diamond > span { transform: rotate(-45deg); color: #ffffff; font-weight: 900; font-size: 11px; letter-spacing: -0.03em; }
          @keyframes homePulse { 0% { transform: scale(0.75); opacity: 0.95; } 100% { transform: scale(1.45); opacity: 0; } }
          .leaflet-tooltip.roman-tip { background: rgba(28,25,23,0.94); color: #fafaf9; border: 1px solid rgba(255,255,255,0.14); border-radius: 8px; font-size: 11px; padding: 4px 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.25); }
        `}</style>

        {/* Interaktive Karte (Leaflet + Canvas Fallback) */}
        <InteractiveMap
          leafletReady={leafletReady}
          mapMode={mapMode}
          onForceCanvas={handleForceCanvas}
          lang={lang}
          showLimes={showLimes}
          filteredSites={filteredSites}
          itinerary={persistedState.itinerary}
          visited={persistedState.visited}
          selectedSiteId={selectedSiteId}
          startCoords={startCoords}
          homeMarker={homeMarker}
          onSelectSite={handleSelectSite}
        />

        {/* Schwebende Kopfleiste & Filterleiste */}
        <div className="fixed top-2.5 left-2.5 right-2.5 sm:top-3 sm:left-3 sm:right-3 z-20 flex flex-col gap-1.5 sm:gap-2 pointer-events-none">
          <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
            <div className="pointer-events-auto flex items-center gap-2 bg-stone-900/95 text-stone-50 backdrop-blur px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl shadow-lg border border-stone-700/60 max-w-full">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400 shrink-0" />
              <span className="text-[11px] sm:text-sm font-semibold tracking-tight truncate">
                {lang === 'en'
                  ? 'Live Map of Roman Sights in Germany'
                  : 'Live-Map römischer Sehenswürdigkeiten in Deutschland'}
              </span>
              <span className="hidden sm:inline text-[11px] text-stone-300 border-l border-stone-700 pl-2 shrink-0">
                {mapMode === 'canvas' ? 'Canvas' : lang === 'en' ? 'Map Live' : 'Karte Live'}
              </span>
            </div>

            <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 sm:gap-2 max-w-full">
              <button
                type="button"
                onClick={() => setLang((l) => (l === 'de' ? 'en' : 'de'))}
                className="bg-stone-800/95 hover:bg-stone-700 text-stone-100 border border-stone-600/70 text-[11px] sm:text-xs font-semibold px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl shadow-lg transition whitespace-nowrap"
              >
                <span className={lang === 'de' ? 'text-amber-300' : 'text-stone-400'}>DE</span>
                <span className="text-stone-400"> / </span>
                <span className={lang === 'en' ? 'text-amber-300' : 'text-stone-400'}>EN</span>
              </button>

              <button
                type="button"
                onClick={() => setMapMode((m) => (m === 'leaflet' ? 'canvas' : 'leaflet'))}
                className="inline-flex items-center gap-0.5 bg-stone-800/95 hover:bg-stone-700 text-stone-100 border border-stone-600/70 text-[11px] sm:text-xs font-semibold p-1 rounded-xl shadow-lg transition whitespace-nowrap"
              >
                <span
                  className={`px-2 py-0.5 rounded-lg transition ${
                    mapMode === 'leaflet' ? 'bg-amber-400 text-stone-950' : 'text-stone-300'
                  }`}
                >
                  {lang === 'en' ? 'Map' : 'Karte'}
                </span>
                <span className="text-stone-500 text-[10px] px-0.5">/</span>
                <span
                  className={`px-2 py-0.5 rounded-lg transition ${
                    mapMode === 'canvas' ? 'bg-amber-400 text-stone-950' : 'text-stone-300'
                  }`}
                >
                  Canvas
                </span>
              </button>

              <button
                type="button"
                aria-pressed={showLimes}
                onClick={() => setShowLimes((v) => !v)}
                className="bg-stone-800/95 hover:bg-stone-700 text-stone-100 border border-red-400/60 text-[11px] sm:text-xs font-semibold px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl shadow-lg transition whitespace-nowrap"
              >
                <span className="inline-flex items-center gap-1.5">
                  <i className="w-2.5 sm:w-3 h-0.5 bg-red-400 inline-block rounded" />
                  <span>
                    Limes:{' '}
                    <span className="text-red-300">
                      {showLimes ? (lang === 'en' ? 'On' : 'An') : lang === 'en' ? 'Off' : 'Aus'}
                    </span>
                  </span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => setProfileOpen(true)}
                className="flex items-center gap-1.5 sm:gap-2 bg-stone-900/95 hover:bg-stone-800 text-stone-100 border border-stone-600/70 text-[11px] sm:text-xs font-semibold px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl shadow-lg transition whitespace-nowrap"
              >
                <span className="text-sm leading-none shrink-0" aria-hidden="true">
                  {member ? rankInfo.current.icon : '👤'}
                </span>
                <span>{lang === 'en' ? 'Profile' : 'Profil'}</span>
                <span
                  className={`hidden md:inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                    member
                      ? 'bg-emerald-900/90 border-emerald-400/60 text-emerald-200'
                      : 'bg-stone-700/80 border-stone-500/50 text-stone-300'
                  }`}
                >
                  {member
                    ? `${lang === 'en' ? rankInfo.current.titleEn : rankInfo.current.title} · ${memberXp} XP`
                    : lang === 'en'
                      ? '🔒 XP requires account'
                      : '🔒 XP nur mit Account'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectedSiteId(null);
                  setItineraryOpen((v) => !v);
                }}
                className="flex items-center gap-1.5 sm:gap-2 bg-amber-700 hover:bg-amber-600 text-white text-[11px] sm:text-xs font-semibold px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-xl shadow-lg transition whitespace-nowrap"
              >
                <span>{lang === 'en' ? 'Itinerary' : 'Itinerarium'}</span>
                <span className="bg-stone-950/40 px-1.5 py-0.5 rounded-md text-[11px] sm:text-xs">
                  {persistedState.itinerary.length}
                </span>
              </button>
            </div>
          </div>

          {/* Filterleiste */}
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 bg-white/95 backdrop-blur border border-stone-300/90 rounded-xl px-2 py-1.5 sm:px-2.5 shadow-md w-full sm:w-fit max-w-full">
            <input
              type="text"
              value={filters.search}
              onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
              placeholder={lang === 'en' ? 'City, museum or site...' : 'Stadt, Museum oder Spot...'}
              className="text-xs border border-stone-300 rounded-lg px-2.5 py-1 bg-stone-50 focus:bg-white focus:outline-none focus:border-amber-700 w-full sm:w-44"
            />
            <select
              value={filters.region}
              onChange={(e) => setFilters((f) => ({ ...f, region: e.target.value }))}
              className="text-xs border border-stone-300 rounded-lg px-2 py-1 bg-stone-50 flex-1 sm:flex-none"
            >
              <option value="all">{lang === 'en' ? 'All Regions' : 'Alle Regionen'}</option>
              {REGIONS.map((r) => (
                <option key={r} value={r}>
                  {lang === 'en' ? REGION_EN[r] || r : r}
                </option>
              ))}
            </select>
            <select
              value={filters.price}
              onChange={(e) =>
                setFilters((f) => ({ ...f, price: e.target.value as FilterState['price'] }))
              }
              className="text-xs border border-stone-300 rounded-lg px-2 py-1 bg-stone-50 flex-1 sm:flex-none"
            >
              <option value="all">{lang === 'en' ? 'All Prices' : 'Alle Preise'}</option>
              <option value="free">{lang === 'en' ? 'Free Only' : 'Nur Kostenfrei'}</option>
              <option value="paid">{lang === 'en' ? 'Paid Only' : 'Nur Eintritt'}</option>
            </select>
            <select
              value={filters.category}
              onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}
              className="text-xs border border-stone-300 rounded-lg px-2 py-1 bg-stone-50 flex-1 sm:flex-none"
            >
              <option value="all">{lang === 'en' ? 'All Categories' : 'Alle Kategorien'}</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {lang === 'en' ? CATEGORY_EN[c] || c : c}
                </option>
              ))}
            </select>
            <button
              type="button"
              aria-pressed={onlyItinerary}
              onClick={() => setOnlyItinerary((v) => !v)}
              className={`text-xs font-semibold px-2.5 py-1 rounded-lg border transition whitespace-nowrap inline-flex items-center gap-1.5 ${
                onlyItinerary
                  ? 'bg-yellow-400 hover:bg-yellow-300 text-stone-950 border-yellow-500 shadow-sm'
                  : 'bg-stone-50 hover:bg-stone-100 text-stone-700 border-stone-300'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${onlyItinerary ? 'bg-stone-950' : 'bg-yellow-500'}`} />
              <span>{lang === 'en' ? 'Only route' : 'Nur Route'}</span>
            </button>
            <span className="text-[11px] font-semibold text-stone-600 px-1.5 whitespace-nowrap">
              {filteredSites.length} {lang === 'en' ? 'Sites' : 'Spots'}
            </span>
          </div>
        </div>

        {/* Kompakte Legende unten links */}
        <div className="fixed bottom-3 left-3 z-20 bg-white/94 backdrop-blur border border-stone-300 rounded-xl px-3 py-2 text-[11px] shadow flex flex-col gap-1.5 max-w-[92vw] sm:max-w-md transition-all">
          <div className="flex items-start justify-between gap-2">
            {legendExpanded && (
              <div className="flex flex-wrap items-center gap-3">
                <span className="flex items-center gap-1.5">
                  <i className="w-2.5 h-2.5 rounded-full bg-green-700 inline-block" />
                  <span>{lang === 'en' ? 'Free' : 'Kostenfrei'}</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <i className="w-2.5 h-2.5 rounded-full bg-red-800 inline-block" />
                  <span>{lang === 'en' ? 'Paid (approx.)' : 'Eintritt (Richtwert)'}</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <i className="w-3.5 h-3.5 rounded-full bg-yellow-500 text-stone-900 font-bold text-[9px] not-italic inline-flex items-center justify-center border border-white shadow-sm">
                    1
                  </i>
                  <span>{lang === 'en' ? 'Itinerary' : 'Itinerarium'}</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <i className="w-3.5 h-3.5 rounded-full bg-red-800 text-white font-bold text-[9px] not-italic inline-flex items-center justify-center border border-white shadow-sm">
                    3
                  </i>
                  <span>{lang === 'en' ? 'Multiple Sites' : 'Mehrere Orte'}</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <LaurelBadge size={17} />
                  <span>{lang === 'en' ? 'Visited (+XP)' : 'Besucht (+XP)'}</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <i className="w-3.5 h-0.5 bg-stone-900 inline-block" />
                  <span>Route</span>
                </span>
                <span className={`flex items-center gap-1.5 ${showLimes ? '' : 'opacity-40'}`}>
                  <i className="w-4 h-0.5 bg-red-400 inline-block rounded" />
                  <span>{lang === 'en' ? 'Limes (solid light red)' : 'Limes (durchgehend hellrot)'}</span>
                </span>
              </div>
            )}
            <button
              type="button"
              aria-expanded={legendExpanded}
              onClick={() => setLegendExpanded((v) => !v)}
              className="px-1.5 py-0.5 rounded-lg hover:bg-stone-200/80 text-stone-600 hover:text-amber-800 font-bold text-xs leading-none shrink-0 transition"
            >
              {legendExpanded ? '▾' : '▸'}
            </button>
          </div>
        </div>

        {/* Impressum & Datenschutz Button unten rechts */}
        <button
          type="button"
          onClick={() => {
            setLegalTab('imprint');
            setLegalOpen(true);
          }}
          className="fixed bottom-3 right-3 z-20 bg-white/92 hover:bg-white backdrop-blur border border-stone-300 text-stone-600 hover:text-stone-900 rounded-xl px-2.5 py-1.5 text-[11px] font-medium shadow transition"
        >
          {lang === 'en' ? 'Legal & Privacy' : 'Impressum & Datenschutz'}
        </button>

        {/* Detail-Drawer */}
        <SiteDrawer
          site={selectedSite}
          lang={lang}
          inItinerary={Boolean(selectedSite && persistedState.itinerary.includes(selectedSite.id))}
          isVisited={Boolean(selectedSite && persistedState.visited.includes(selectedSite.id))}
          isLoggedIn={Boolean(member)}
          onClose={() => setSelectedSiteId(null)}
          onToggleItinerary={handleToggleItinerary}
          onToggleVisited={handleToggleVisited}
        />

        {/* Itinerarium-Sidebar */}
        <ItinerarySidebar
          open={itineraryOpen}
          lang={lang}
          state={persistedState}
          isLoggedIn={Boolean(member)}
          startCoords={startCoords}
          aiNote={aiNote}
          onlyItinerary={onlyItinerary}
          onToggleOnlyItinerary={() => setOnlyItinerary((v) => !v)}
          onClose={() => setItineraryOpen(false)}
          onChangeStartType={(startType) => setPersistedState((p) => ({ ...p, startType }))}
          onChangeStartSpot={(startSpotId) => setPersistedState((p) => ({ ...p, startSpotId }))}
          onSelectHomeAddress={(homeAddress) =>
            setPersistedState((p) => ({ ...p, homeAddress, startType: 'address' }))
          }
          onOpenLogin={() => {
            setItineraryOpen(false);
            setProfileOpen(true);
          }}
          onOptimize={handleOptimize}
          onQuickAdd={handleAddToItinerary}
          onMoveStop={handleMoveStop}
          onRemoveStop={handleRemoveStop}
          onClear={() => {
            setPersistedState((p) => ({ ...p, itinerary: [] }));
            setAiNote(null);
          }}
          onOpenShare={() => setShareOpen(true)}
        />

        {/* Teilen-Modal */}
        <ShareModal
          open={shareOpen}
          lang={lang}
          state={persistedState}
          onClose={() => setShareOpen(false)}
        />

        {/* Vollbild Member-Portal */}
        <MemberPortalPage
          open={profileOpen}
          lang={lang}
          member={member}
          state={persistedState}
          startCoords={startCoords}
          onClose={() => setProfileOpen(false)}
          onLoginMember={(profile) => setMember(profile)}
          onLogout={handleLogout}
          onSaveHomeAddress={(homeAddress) =>
            setPersistedState((p) => ({
              ...p,
              homeAddress,
              startType: homeAddress ? 'address' : p.startType === 'address' ? 'none' : p.startType
            }))
          }
          onToggleVisited={handleToggleVisited}
          onClearVisited={() => setPersistedState((p) => ({ ...p, visited: [] }))}
          onAddToItinerary={handleAddToItinerary}
          onOpenItinerary={() => {
            setProfileOpen(false);
            setItineraryOpen(true);
          }}
          onOpenLegal={() => {
            setLegalTab('imprint');
            setLegalOpen(true);
          }}
          onDeleteAllData={handleDeleteAllData}
        />

        {/* Impressum / Datenschutz / Quellen Modal (immer über Karte & Member-Portal) */}
        <LegalModal
          open={legalOpen}
          lang={lang}
          tab={legalTab}
          onChangeTab={setLegalTab}
          onClose={() => setLegalOpen(false)}
        />
      </div>
  );
}