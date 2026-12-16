import {
  Activity,
  ArrowDownToLine,
  ArrowLeftRight,
  BookOpen,
  BriefcaseBusiness,
  ChartNoAxesCombined,
  ClipboardCheck,
  ClipboardList,
  Laptop,
  LayoutDashboard,
  Package,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Ticket,
  UserCheck,
  Users,
  type LucideIcon,
} from 'lucide-react';

export type NavigationItem = {
  label: string;
  path: string;
  icon: LucideIcon;
};

export type FormFieldDefinition = {
  name: string;
  label: string;
  type?: 'text' | 'email' | 'password' | 'number' | 'date' | 'textarea' | 'select' | 'checkbox';
  required?: boolean;
  options?: string[];
  placeholder?: string;
};

export type ModuleDefinition = {
  title: string;
  subtitle: string;
  endpoint: string;
  columns: Array<{ key: string; label: string }>;
  canSearch?: boolean;
  paginated?: boolean;
  createFields?: FormFieldDefinition[];
  adminOnlyCreate?: boolean;
  editFields?: FormFieldDefinition[];
  adminOnlyDelete?: boolean;
  wrapAsset?: boolean;
};

export const assetFormFields: FormFieldDefinition[] = [
  { name: 'asset_tag', label: 'Nom Machine / Référence (ex: ÉQUIPEMENT-SOCIÉTÉ-DÉPARTEMENT-NOM)', required: true, placeholder: 'ÉQUIPEMENT-SOCIÉTÉ-DÉPARTEMENT-NOM' },
  { name: 'serial_number', label: 'Numéro de série (S/N)', placeholder: 'Ex: 5CD1234ABC' },
  { name: 'type', label: 'Type d’équipement', type: 'select', options: ['laptop', 'desktop', 'pax_terminal', 'ecran', 'imprimante', 'telephone', 'tablette', 'serveur', 'reseau'], required: true },
  { name: 'marque', label: 'Marque', required: true, placeholder: 'Dell, HP, Lenovo, Apple…' },
  { name: 'modele', label: 'Modèle', placeholder: 'Latitude 5540, EliteBook…' },
  { name: 'site', label: 'Site / Localisation', type: 'select', options: ['BOUAKE', 'ABIDJAN', 'BOUAFLE', 'KATIOLA', 'AZAGUIE', 'DJEBOA', 'YAMOUSSOUKRO'] },
  { name: 'departement', label: 'Département', type: 'select', options: ['Direction IT', 'CAJOOMA', 'COMPTABILITE', 'Commercial', 'RH', 'Logistique', 'Direction Générale'] },
  { name: 'utilisateur_actuel', label: 'Nom d’utilisateur', placeholder: 'Nom et prénom (ex: OUATTARA MARCEL)' },
  { name: 'statut', label: 'Statut', type: 'select', options: ['en_service', 'en_stock', 'en_maintenance', 'hors_service', 'reforme'] },
  { name: 'specs.cpu', label: 'Processeur (CPU)', placeholder: 'Intel Core i5 / i7, Ryzen…' },
  { name: 'specs.ram', label: 'Mémoire RAM', placeholder: '8 Go, 16 Go, 32 Go…' },
  { name: 'specs.stockage', label: 'Disque / Stockage', placeholder: '256 Go SSD, 512 Go NVMe…' },
  { name: 'specs.os', label: 'Système d’exploitation (OS)', placeholder: 'Windows 11 Pro, Windows 10…' },
  { name: 'specs.version_os', label: 'Version OS', placeholder: '23H2, 22H2…' },
  { name: 'specs.hostname', label: 'Nom réseau (Hostname)' },
  { name: 'specs.ip_address', label: 'Adresse IP', placeholder: '192.168.1.x' },
  { name: 'specs.mac_address', label: 'Adresse MAC', placeholder: 'AA:BB:CC:DD:EE:FF' },
  { name: 'specs.imei', label: 'IMEI (si mobile / terminal PAX)' },
  { name: 'couts.prix', label: 'Prix d’acquisition (XOF)', type: 'number', placeholder: 'Ex: 650000' },
  { name: 'couts.date_acquisition', label: 'Date d’acquisition', type: 'date' },
  { name: 'couts.fin_garantie', label: 'Date de fin de garantie', type: 'date' },
  { name: 'couts.fournisseur', label: 'Fournisseur', placeholder: 'Nom du prestataire / vendeur' },
  { name: 'couts.bon_commande', label: 'N° Bon de commande' },
  { name: 'securite.defender', label: 'Microsoft Defender actif', type: 'checkbox' },
  { name: 'securite.edr', label: 'Agent EDR déployé', type: 'checkbox' },
  { name: 'securite.intune', label: 'Enrôlé Microsoft Intune', type: 'checkbox' },
  { name: 'securite.entra_id', label: 'Joint à Entra ID (Azure AD)', type: 'checkbox' },
  { name: 'securite.bitlocker', label: 'Chiffrement BitLocker actif', type: 'checkbox' },
  { name: 'securite.onedrive', label: 'Sauvegarde OneDrive active', type: 'checkbox' },
  { name: 'notes', label: 'Notes ou observations', type: 'textarea' },
];

export const modules: Record<string, ModuleDefinition> = {
  '/assets': {
    title: 'Inventaire du parc',
    subtitle: 'Équipements informatiques',
    endpoint: '/assets',
    canSearch: true,
    paginated: true,
    wrapAsset: true,
    createFields: assetFormFields,
    editFields: assetFormFields,
    adminOnlyDelete: true,
    columns: [
      { key: 'asset_tag', label: 'Référence' }, { key: 'serial_number', label: 'N° Série' },
      { key: 'type', label: 'Type' }, { key: 'marque', label: 'Marque' },
      { key: 'modele', label: 'Modèle' }, { key: 'utilisateur_actuel', label: 'Nom d’utilisateur' },
      { key: 'site', label: 'Site' }, { key: 'statut', label: 'État' },
    ],
  },
  '/affectations': {
    title: 'Affectations', subtitle: 'Attribution et décharge de matériel', endpoint: '/affectations',
    canSearch: true, paginated: true,
    columns: [
      { key: 'asset.asset_tag', label: 'Nom Machine' },
      { key: 'user.nom', label: 'Nom Utilisateur' },
      { key: 'user.prenom', label: 'Prénom' },
      { key: 'user.departement', label: 'Département' },
      { key: 'user.site', label: 'Site / Localisation' },
      { key: 'date_attribution', label: 'Date d’attribution' },
      { key: 'date_retrait', label: 'Date de retrait' },
      { key: 'actif', label: 'Statut' },
    ],
    createFields: [
      { name: 'asset_id', label: 'ID ou Référence Équipement', type: 'number', required: true, placeholder: 'Ex: 1' },
      { name: 'nom', label: 'Nom Utilisateur Actuel', required: true, placeholder: 'Ex: OUATTARA' },
      { name: 'prenom', label: 'Prénom Utilisateur', required: true, placeholder: 'Ex: MIGNINIBIN MARCEL' },
      { name: 'departement', label: 'Département', type: 'select', options: ['Direction IT', 'CAJOOMA', 'COMPTABILITE', 'Commercial', 'RH', 'Logistique', 'Direction Générale'] },
      { name: 'site', label: 'Site / Localisation', type: 'select', options: ['BOUAKE', 'ABIDJAN', 'BOUAFLE', 'KATIOLA', 'AZAGUIE', 'DJEBOA', 'YAMOUSSOUKRO'] },
      { name: 'date_attribution', label: 'Date d’attribution', type: 'date', required: true },
      { name: 'ancien_utilisateur', label: 'Ancien Utilisateur (si réattribution)', placeholder: 'Nom et prénom' },
      { name: 'motif', label: 'Motif / Bon de commande / Notes', type: 'textarea', placeholder: 'N° Bon de commande, motif d\'attribution…' },
    ],
    editFields: [
      { name: 'nom', label: 'Nom utilisateur', required: true },
      { name: 'prenom', label: 'Prénom utilisateur', required: true },
      { name: 'departement', label: 'Département', type: 'select', options: ['Direction IT', 'CAJOOMA', 'COMPTABILITE', 'Commercial', 'RH', 'Logistique', 'Direction Générale'] },
      { name: 'site', label: 'Site / Localisation', type: 'select', options: ['BOUAKE', 'ABIDJAN', 'BOUAFLE', 'KATIOLA', 'AZAGUIE', 'DJEBOA', 'YAMOUSSOUKRO'] },
      { name: 'date_attribution', label: 'Date d’attribution', type: 'date', required: true },
      { name: 'date_retrait', label: 'Date de retrait', type: 'date' },
      { name: 'motif', label: 'Motif / Notes', type: 'textarea' },
      { name: 'actif', label: 'Affectation active', type: 'checkbox' },
    ],
  },
  '/tickets': {
    title: 'Tickets IT', subtitle: 'Demandes et incidents', endpoint: '/tickets', canSearch: true,
    paginated: true,
    columns: [
      { key: 'numero', label: 'Numéro' }, { key: 'titre', label: 'Sujet' },
      { key: 'type', label: 'Type' }, { key: 'priorite', label: 'Priorité' },
      { key: 'statut', label: 'État' }, { key: 'technicien_username', label: 'Technicien' },
      { key: 'asset_tag', label: 'Équipement' }, { key: 'site', label: 'Site' },
      { key: 'sla_deadline', label: 'Échéance SLA' }, { key: 'created_at', label: 'Créé le' },
    ],
    createFields: [
      { name: 'titre', label: 'Sujet du ticket', required: true, placeholder: 'Ex: Problème d\'écran, mot de passe…' },
      { name: 'type', label: 'Type de ticket', type: 'select', options: ['incident', 'demande', 'assistance', 'panne_materielle'], required: true },
      { name: 'priorite', label: 'Niveau de priorité', type: 'select', options: ['basse', 'moyenne', 'haute', 'critique'], required: true },
      { name: 'asset_id', label: 'Identifiant équipement concerné (optionnel)', type: 'number' },
      { name: 'description', label: 'Description détaillée', type: 'textarea', required: true, placeholder: 'Décrivez précisément le problème ou le besoin…' },
    ],
    editFields: [
      { name: 'titre', label: 'Sujet du ticket', required: true },
      { name: 'statut', label: 'État d’avancement', type: 'select', options: ['ouvert', 'en_cours', 'en_attente', 'resolu', 'ferme', 'annule'] },
      { name: 'priorite', label: 'Niveau de priorité', type: 'select', options: ['critique', 'haute', 'moyenne', 'basse'] },
      { name: 'type', label: 'Type de ticket', type: 'select', options: ['incident', 'demande', 'assistance', 'panne_materielle', 'maintenance'] },
      { name: 'technicien_id', label: 'Technicien assigné', type: 'number' },
      { name: 'description', label: 'Description', type: 'textarea', required: true },
    ],
  },
  '/licences': {
    title: 'Licences', subtitle: 'Logiciels et abonnements', endpoint: '/licences', canSearch: true,
    columns: [
      { key: 'nom', label: 'Logiciel' }, { key: 'editeur', label: 'Éditeur' },
      { key: 'quota_max', label: 'Quota' }, { key: 'date_expiration', label: 'Expiration' },
      { key: '_licence_statut', label: 'État' },
      { key: 'cout', label: 'Coût' },
    ],
    adminOnlyCreate: true,
    adminOnlyDelete: true,
    createFields: [
      { name: 'nom', label: 'Nom du logiciel', required: true },
      { name: 'editeur', label: 'Éditeur' },
      { name: 'cle_activation', label: 'Clé d’activation' },
      { name: 'date_expiration', label: 'Date d’expiration', type: 'date' },
      { name: 'quota_max', label: 'Nombre de licences', type: 'number' },
      { name: 'cout', label: 'Coût', type: 'number' },
      { name: 'notes', label: 'Notes', type: 'textarea' },
    ],
    editFields: [
      { name: 'nom', label: 'Nom du logiciel', required: true },
      { name: 'editeur', label: 'Éditeur' },
      { name: 'cle_activation', label: 'Clé d’activation' },
      { name: 'date_expiration', label: 'Date d’expiration', type: 'date' },
      { name: 'quota_max', label: 'Nombre de licences', type: 'number' },
      { name: 'cout', label: 'Coût', type: 'number' },
      { name: 'notes', label: 'Notes', type: 'textarea' },
    ],
  },
  '/consommables': {
    title: 'Consommables', subtitle: 'Stocks et mouvements', endpoint: '/consommables', canSearch: true,
    columns: [
      { key: 'nom', label: 'Consommable' }, { key: 'categorie', label: 'Catégorie' },
      { key: 'stock_initial', label: 'Stock initial' },
      { key: 'stock_entree', label: 'Stock entrée' },
      { key: 'stock_sortie', label: 'Stock sortie' },
      { key: 'quantite', label: 'Stock restant' },
      { key: 'seuil_alerte', label: 'Seuil d’alerte' },
      { key: 'emplacement', label: 'Emplacement' },
    ],
    createFields: [
      { name: 'nom', label: 'Nom du consommable', required: true },
      { name: 'categorie', label: 'Catégorie' },
      { name: 'stock_initial', label: 'Stock initial', type: 'number' },
      { name: 'seuil_alerte', label: 'Seuil d’alerte', type: 'number' },
      { name: 'emplacement', label: 'Emplacement' },
    ],
    editFields: [
      { name: 'nom', label: 'Nom du consommable', required: true },
      { name: 'categorie', label: 'Catégorie' },
      { name: 'stock_initial', label: 'Stock initial', type: 'number' },
      { name: 'stock_entree', label: 'Stock entrée', type: 'number' },
      { name: 'stock_sortie', label: 'Stock sortie', type: 'number' },
      { name: 'quantite', label: 'Stock restant', type: 'number', required: true },
      { name: 'seuil_alerte', label: 'Seuil d’alerte', type: 'number' },
      { name: 'emplacement', label: 'Emplacement' },
    ],
  },
  '/maintenances': {
    title: 'Maintenances', subtitle: 'Interventions et planning', endpoint: '/maintenances',
    columns: [
      { key: 'asset.asset_tag', label: 'Équipement' }, { key: 'date_prevue', label: 'Date prévue' },
      { key: 'type', label: 'Type' }, { key: 'description', label: 'Description' },
      { key: 'statut', label: 'État' },
    ],
    createFields: [
      { name: 'asset_id', label: 'Équipement concerné', type: 'number', required: true },
      { name: 'date_prevue', label: 'Date prévue', type: 'date', required: true },
      { name: 'type', label: 'Type d’intervention', type: 'select', options: ['preventive', 'corrective', 'evolutive'], required: true },
      { name: 'statut', label: 'État initial', type: 'select', options: ['planifiee', 'en_cours', 'terminee', 'annulee'] },
      { name: 'description', label: 'Description des travaux', type: 'textarea', required: true },
      { name: 'technicien_id', label: 'Identifiant technicien', type: 'number' },
      { name: 'cout', label: 'Coût (XOF)', type: 'number' },
    ],
    editFields: [
      { name: 'date_prevue', label: 'Date prévue', type: 'date', required: true },
      { name: 'statut', label: 'État de la maintenance', type: 'select', options: ['planifiee', 'en_cours', 'terminee', 'annulee'] },
      { name: 'type', label: 'Type d’intervention', type: 'select', options: ['preventive', 'corrective', 'evolutive'] },
      { name: 'technicien_id', label: 'Technicien assigné', type: 'number' },
      { name: 'description', label: 'Description des travaux', type: 'textarea', required: true },
      { name: 'cout', label: 'Coût', type: 'number' },
    ],
  },
  '/wiki': {
    title: 'Base de connaissances', subtitle: 'Guides et procédures IT', endpoint: '/wiki', canSearch: true,
    columns: [
      { key: 'titre', label: 'Titre' }, { key: 'categorie', label: 'Catégorie' },
      { key: 'auteur_nom', label: 'Auteur' }, { key: 'updated_at', label: 'Mis à jour' },
    ],
    createFields: [
      { name: 'titre', label: 'Titre de l’article', required: true },
      { name: 'categorie', label: 'Catégorie' },
      { name: 'contenu', label: 'Contenu', type: 'textarea', required: true },
      { name: 'est_public', label: 'Article public', type: 'checkbox' },
    ],
    editFields: [
      { name: 'titre', label: 'Titre de l’article', required: true },
      { name: 'categorie', label: 'Catégorie' },
      { name: 'contenu', label: 'Contenu', type: 'textarea', required: true },
      { name: 'est_public', label: 'Article public', type: 'checkbox' },
    ],
  },
  '/users': {
    title: 'Gestion des Accès', subtitle: 'Comptes applicatifs (Admin, Technicien, Lecteur)', endpoint: '/users', canSearch: true,
    columns: [
      { key: 'username', label: 'Identifiant' },
      { key: 'role', label: 'Rôle applicatif' },
      { key: 'nom', label: 'Nom' },
      { key: 'prenom', label: 'Prénom' },
      { key: 'email', label: 'Adresse e-mail' },
      { key: 'actif', label: 'État du compte' },
    ],
    adminOnlyCreate: true,
    createFields: [
      { name: 'username', label: 'Identifiant de connexion', required: true, placeholder: 'Ex: j.dupont' },
      { name: 'password', label: 'Mot de passe temporaire', type: 'password', required: true, placeholder: 'Min. 8 caractères (1 maj., 1 chiffre)' },
      { name: 'role', label: 'Rôle du compte', type: 'select', options: ['lecteur', 'technicien', 'admin'], required: true },
      { name: 'nom', label: 'Nom de famille', required: true },
      { name: 'prenom', label: 'Prénom', required: true },
      { name: 'email', label: 'Adresse e-mail professionnelle', type: 'email' },
    ],
    editFields: [
      { name: 'username', label: 'Identifiant de connexion', required: true },
      { name: 'password', label: 'Nouveau mot de passe (optionnel)', type: 'password', placeholder: 'Laisser vide pour conserver l’actuel' },
      { name: 'role', label: 'Rôle du compte', type: 'select', options: ['lecteur', 'technicien', 'admin'], required: true },
      { name: 'nom', label: 'Nom de famille', required: true },
      { name: 'prenom', label: 'Prénom', required: true },
      { name: 'email', label: 'Adresse e-mail professionnelle', type: 'email' },
      { name: 'actif', label: 'Compte actif', type: 'checkbox' },
    ],
  },
};

export const navigation: NavigationItem[] = [
  { label: 'Tableau de bord', path: '/', icon: LayoutDashboard },
  { label: 'Mon Espace IT', path: '/mes-equipements', icon: UserCheck },
  { label: 'Demandes de matériel', path: '/demandes-materiel', icon: ClipboardList },
  { label: 'Inventaire du parc', path: '/assets', icon: Laptop },
  { label: 'Affectations', path: '/affectations', icon: ArrowLeftRight },
  { label: 'Tickets IT', path: '/tickets', icon: Ticket },
  { label: 'Licences', path: '/licences', icon: ShieldCheck },
  { label: 'Consommables', path: '/consommables', icon: Package },
  { label: 'Maintenances', path: '/maintenances', icon: Activity },
  { label: 'Audits & Inventaire', path: '/audits', icon: ClipboardCheck },
  { label: 'Base de connaissances', path: '/wiki', icon: BookOpen },
  { label: 'Gestion des Accès', path: '/users', icon: Users },
  { label: 'Journal d\'Audit', path: '/logs', icon: ShieldAlert },
  { label: 'Paramètres DSI', path: '/settings', icon: Settings },
  { label: 'Rapports', path: '/reports', icon: ChartNoAxesCombined },
  { label: 'Recherche globale', path: '/search', icon: Search },
  { label: 'Import / Export', path: '/import-export', icon: ArrowDownToLine },
];

export function navigationIcon(path: string): LucideIcon {
  return navigation.find((item) => item.path === path)?.icon ?? BriefcaseBusiness;
}

export const pageTitles: Record<string, { title: string; subtitle: string; icon: LucideIcon }> = {
  ...Object.fromEntries(Object.entries(modules).map(([path, module]) => [path, {
    title: module.title,
    subtitle: module.subtitle,
    icon: navigationIcon(path),
  }])),
  '/mes-equipements': { title: 'Mon Espace IT', subtitle: 'Mes équipements attribués et signalement rapide', icon: UserCheck },
  '/demandes-materiel': { title: 'Demandes de matériel', subtitle: 'Soumission, validation et suivi des demandes', icon: ClipboardList },
  '/audits': { title: 'Audits & Inventaire', subtitle: 'Campagnes d\'inventaire physique et pointage terrain', icon: ClipboardCheck },
  '/logs': { title: 'Journal d\'Audit', subtitle: 'Traçabilité des actions et alertes e-mail', icon: ShieldAlert },
  '/settings': { title: 'Paramètres DSI', subtitle: 'Règles d\'amortissement, seuils et messagerie SMTP', icon: Settings },
  '/reports': { title: 'Rapports', subtitle: 'Indicateurs et analyses', icon: ChartNoAxesCombined },
  '/search': { title: 'Recherche globale', subtitle: 'Retrouver rapidement une information', icon: Search },
  '/import-export': { title: 'Import / Export', subtitle: 'Échanger les données du parc', icon: ArrowDownToLine },
};

export function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

export function extractRows(value: unknown, depth = 0): Record<string, unknown>[] {
  if (depth > 3) return [];
  if (Array.isArray(value)) return value.map(asRecord).filter((row): row is Record<string, unknown> => row !== null);
  const record = asRecord(value);
  if (!record) return [];
  for (const key of ['items', 'rows', 'results', 'data']) {
    if (Array.isArray(record[key])) return extractRows(record[key], depth + 1);
  }
  for (const key of ['data', 'result']) {
    if (record[key] !== undefined) {
      const nested = extractRows(record[key], depth + 1);
      if (nested.length) return nested;
    }
  }
  return [];
}

export function getPath(record: Record<string, unknown>, path: string): unknown {
  const direct = record[path];
  if (direct !== undefined) return direct;
  const nested = path.split('.').reduce<unknown>((value, key) => asRecord(value)?.[key], record);
  if (nested !== undefined) return nested;
  if (path === 'asset.asset_tag') return record.asset_tag ?? record['Nom Machine'] ?? record.nom_machine;
  if (path === 'user.nom') return record.user_nom ?? record.nom ?? record.utilisateur_nom;
  if (path === 'user.prenom') return record.user_prenom ?? record.prenom;
  if (path === 'user.departement') return record.departement ?? record.user_dept;
  if (path === 'user.site') return record.site ?? record.user_site;
  return undefined;
}

export function cellText(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Oui' : 'Non';
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return value.toLocaleString('fr-FR');
  if (Array.isArray(value)) return value.map(cellText).join(', ');
  const object = asRecord(value);
  if (object) {
    const name = [object.prenom, object.nom].filter((part): part is string => typeof part === 'string').join(' ');
    return name || String(object.asset_tag ?? object.nom_machine ?? object.titre ?? object.id ?? '—');
  }
  return String(value);
}

export function getEditFieldValue(record: Record<string, unknown>, field: FormFieldDefinition) {
  const asset = asRecord(record.asset);
  const user = asRecord(record.user);
  const values: Record<string, unknown> = {
    asset_tag: record.asset_tag ?? record['Nom Machine'],
    asset_id: record.asset_id ?? asset?.id,
    nom: record.user_nom ?? user?.nom ?? record.nom,
    prenom: record.user_prenom ?? user?.prenom ?? record.prenom,
    departement: record.departement ?? user?.departement,
    site: record.site ?? user?.site,
  };
  let value = values[field.name] ?? record[field.name];
  if (value === undefined && field.name.includes('.')) {
    const [section, key] = field.name.split('.');
    const sectionObj = asRecord(record[section]);
    value = sectionObj?.[key] ?? record[key];
  }
  if (field.type === 'checkbox') return value === true || value === 1 || value === '1';
  if (value === null || value === undefined) return '';
  if (field.type === 'date') return String(value).slice(0, 10);
  return String(value);
}
