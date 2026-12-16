import { useEffect, useState, type FormEvent } from 'react';
import { Pencil, Plus, X } from 'lucide-react';
import { apiRequest } from '../api';
import { enqueueOfflineAction } from '../offlineQueue';
import {
  extractRows,
  getEditFieldValue,
  type ModuleDefinition,
} from '../moduleDefinitions';

export function CreateItemDialog({
  definition,
  token,
  mode = 'create',
  initialRecord,
  onClose,
  onCreated,
}: {
  definition: ModuleDefinition;
  token: string | null;
  mode?: 'create' | 'edit';
  initialRecord?: Record<string, unknown>;
  onClose: () => void;
  onCreated: () => void;
}) {
  const fields = mode === 'edit' ? definition.editFields ?? [] : definition.createFields ?? [];
  const [values, setValues] = useState<Record<string, string | boolean>>(() => Object.fromEntries(
    fields.map((field) => [
      field.name,
      mode === 'edit' && initialRecord
        ? getEditFieldValue(initialRecord, field)
        : field.type === 'checkbox' ? false : field.type === 'select' ? field.options?.[0] ?? '' : '',
    ]),
  ));
  const [assetOptions, setAssetOptions] = useState<Array<{ id: number; label: string }>>([]);
  const [techOptions, setTechOptions] = useState<Array<{ id: number; label: string }>>([]);
  const [userSuggestions, setUserSuggestions] = useState<string[]>([]);
  const [collaborators, setCollaborators] = useState<Array<{ nom: string; prenom: string; departement?: string; site?: string }>>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [nomSociete, setNomSociete] = useState('CC');
  const [nomBeneficiaire, setNomBeneficiaire] = useState('');

  useEffect(() => {
    if (mode === 'edit' && definition.wrapAsset && initialRecord?.id) {
      apiRequest<Record<string, unknown>>(`/assets/${initialRecord.id}`, { token })
        .then((fullAsset) => {
          setValues(Object.fromEntries(
            fields.map((field) => [field.name, getEditFieldValue(fullAsset, field)]),
          ));
        })
        .catch(() => {});
    }
  }, [definition.wrapAsset, fields, initialRecord?.id, mode, token]);

  useEffect(() => {
    if (mode === 'create' && fields.some((f) => f.name === 'asset_id')) {
      apiRequest<unknown>('/assets?limit=150', { token })
        .then((res) => {
          const list = extractRows(res);
          const opts = list.map((a) => {
            const tag = String(a.asset_tag ?? a['Nom Machine'] ?? a.nom_machine ?? a.id);
            const desc = [a.marque, a.modele].filter(Boolean).join(' ');
            const statut = a.statut ? ` [${a.statut}]` : '';
            return {
              id: Number(a.id),
              label: `${tag}${desc ? ` — ${desc}` : ''}${statut}`,
            };
          });
          setAssetOptions(opts);
        })
        .catch(() => {});
    }
  }, [fields, mode, token]);

  useEffect(() => {
    const needsCollaborateurs =
      fields.some((f) => f.name === 'utilisateur_actuel') ||
      (definition.endpoint === '/affectations' && fields.some((f) => f.name === 'nom'));
    if (needsCollaborateurs) {
      apiRequest<unknown>('/users/collaborateurs?limit=200', { token })
        .then((res) => {
          const list = extractRows(res);
          const parsed = list
            .map((u) => ({
              nom: typeof u.nom === 'string' ? u.nom.trim() : '',
              prenom: typeof u.prenom === 'string' ? u.prenom.trim() : '',
              departement: typeof u.departement === 'string' ? u.departement.trim() : undefined,
              site: typeof u.site === 'string' ? u.site.trim() : undefined,
            }))
            .filter((u) => u.nom || u.prenom);
          setCollaborators(parsed);
          const names = Array.from(new Set(
            parsed
              .map((u) => [u.prenom, u.nom].filter(Boolean).join(' ').trim())
              .filter(Boolean),
          )).sort((a, b) => a.localeCompare(b, 'fr'));
          setUserSuggestions(names);
        })
        .catch(() => {});
    }
  }, [definition.endpoint, fields, token]);

  useEffect(() => {
    if (fields.some((f) => f.name === 'technicien_id')) {
      apiRequest<unknown>('/users/techniciens', { token })
        .then((res) => {
          const list = extractRows(res);
          const opts = list.map((t) => {
            const fullName = [t.prenom, t.nom].filter((p): p is string => typeof p === 'string' && p.trim() !== '').join(' ').trim();
            const label = fullName ? `${fullName} (${String(t.username ?? t.role ?? '')})` : String(t.username ?? `#${t.id}`);
            return { id: Number(t.id), label };
          });
          setTechOptions(opts);
        })
        .catch(() => {});
    }
  }, [fields, token]);

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape' && !saving) onClose();
    }
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [onClose, saving]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (mode === 'edit' && (!Number.isInteger(Number(initialRecord?.id)) || Number(initialRecord?.id) <= 0)) {
      setError('Impossible de modifier cet élément : identifiant invalide.');
      return;
    }
    if (mode === 'create' && definition.endpoint === '/users' && Boolean(values.username) !== Boolean(values.password)) {
      setError('Pour créer un accès, renseignez à la fois l’identifiant et le mot de passe.');
      return;
    }
    setSaving(true);
    try {
      const body = fields.reduce<Record<string, string | number | boolean | null>>((result, field) => {
        const value = values[field.name];
        if (field.type === 'checkbox') {
          result[field.name] = Boolean(value);
          return result;
        }
        const text = String(value ?? '').trim();
        if (!text) {
          if (mode === 'edit' && !field.required) result[field.name] = null;
          return result;
        }
        if (field.name === 'role' && !values.username) return result;
        result[field.name] = field.type === 'number' ? Number(text) : text;
        return result;
      }, {});
      if (mode === 'edit' && definition.endpoint === '/affectations' && initialRecord?.user_id) {
        body.user_id = Number(initialRecord.user_id);
      }
      const id = Number(initialRecord?.id);
      let requestBody: unknown = body;
      if (definition.wrapAsset) {
        const assetPayload: Record<string, unknown> = {};
        const specsPayload: Record<string, unknown> = {};
        const securitePayload: Record<string, unknown> = {};
        const coutsPayload: Record<string, unknown> = {};
        let utilisateurActuel: unknown;
        for (const [key, val] of Object.entries(body)) {
          if (key === 'utilisateur_actuel') utilisateurActuel = val;
          else if (key.startsWith('specs.')) specsPayload[key.slice(6)] = val;
          else if (key.startsWith('securite.')) securitePayload[key.slice(9)] = val;
          else if (key.startsWith('couts.')) coutsPayload[key.slice(6)] = val;
          else assetPayload[key] = val;
        }
        requestBody = {
          asset: assetPayload,
          ...(utilisateurActuel !== undefined ? { utilisateur_actuel: utilisateurActuel } : {}),
          ...(Object.keys(specsPayload).length > 0 ? { specs: specsPayload } : {}),
          ...(Object.keys(securitePayload).length > 0 ? { securite: securitePayload } : {}),
          ...(Object.keys(coutsPayload).length > 0 ? { couts: coutsPayload } : {}),
        };
      }
      const targetEndpoint = mode === 'edit' ? `${definition.endpoint}/${id}` : definition.endpoint;
      const targetMethod = mode === 'edit' ? 'PUT' : 'POST';
      const offlineSupported = ['/assets', '/affectations', '/tickets'].includes(definition.endpoint);

      const enqueueCurrentAction = () => {
        const type = definition.endpoint === '/assets'
          ? (mode === 'edit' ? 'ASSET_UPDATE' : 'ASSET_CREATE')
          : definition.endpoint === '/affectations'
            ? 'AFFECTATION_CREATE'
            : 'TICKET_CREATE';
        enqueueOfflineAction({
          type,
          endpoint: targetEndpoint,
          method: targetMethod,
          body: requestBody as Record<string, unknown>,
          label: `${mode === 'edit' ? 'Mise à jour' : 'Création'} ${definition.endpoint.slice(1)}`,
        });
        onCreated();
      };

      if (!navigator.onLine && offlineSupported) {
        enqueueCurrentAction();
        return;
      }

      try {
        await apiRequest<unknown>(targetEndpoint, {
          method: targetMethod,
          token,
          body: requestBody,
        });
        onCreated();
      } catch (reqErr) {
        const isNetErr = reqErr instanceof Error && 'status' in reqErr && (reqErr as { status: number }).status === 0;
        if ((isNetErr || !navigator.onLine) && offlineSupported) {
          enqueueCurrentAction();
          return;
        }
        throw reqErr;
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'La création a échoué.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
      <section className="create-dialog" role="dialog" aria-modal="true" aria-labelledby="create-dialog-title">
        <div className="dialog-heading">
          <div><span className="eyebrow">{mode === 'edit' ? 'MODIFICATION' : 'NOUVEL ENREGISTREMENT'}</span><h2 id="create-dialog-title">{mode === 'edit' ? `Modifier ${definition.title.toLowerCase()}` : `Ajouter à ${definition.title.toLowerCase()}`}</h2></div>
          <button className="icon-button dialog-close" onClick={onClose} disabled={saving} aria-label="Fermer"><X size={19} /></button>
        </div>
        <form className="create-form" onSubmit={submit}>
          {definition.wrapAsset && (
            <div className="finance-subbox" style={{ marginBottom: 14, padding: 12 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#0284c7', marginBottom: 8 }}>
                Assistant de nomenclature : ÉQUIPEMENT-SOCIÉTÉ-DÉPARTEMENT-NOM (ex: PC-CC-IT-YVES)
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <input
                  type="text"
                  className="input"
                  style={{ width: 90, padding: '5px 8px', fontSize: 12 }}
                  placeholder="Société (CC)"
                  value={nomSociete}
                  onChange={(e) => setNomSociete(e.target.value.toUpperCase())}
                />
                <input
                  type="text"
                  className="input"
                  style={{ flex: 1, minWidth: 140, padding: '5px 8px', fontSize: 12 }}
                  placeholder="Nom utilisateur (ex: YVES)"
                  list="asset-users-datalist"
                  value={nomBeneficiaire}
                  onChange={(e) => setNomBeneficiaire(e.target.value.toUpperCase())}
                />
                <button
                  type="button"
                  className="button button-secondary"
                  style={{ padding: '5px 10px', fontSize: 11 }}
                  onClick={() => {
                    const typeVal = String(values.type || 'laptop').toLowerCase();
                    const prefix = typeVal === 'laptop' || typeVal === 'desktop' ? 'PC'
                      : typeVal === 'imprimante' ? 'IMP'
                      : typeVal === 'ecran' ? 'ECR'
                      : typeVal === 'pax_terminal' ? 'PAX'
                      : typeVal === 'telephone' ? 'TEL'
                      : typeVal.slice(0, 3).toUpperCase();
                    const soc = (nomSociete || 'CC').trim().toUpperCase();
                    const deptRaw = String(values.departement || 'IT').trim().toUpperCase();
                    const dept = deptRaw.includes('IT') ? 'IT' : deptRaw.slice(0, 4).replace(/[^A-Z0-9]/g, '');
                    const rawBenef = (nomBeneficiaire || String(values.utilisateur_actuel || '') || 'YVES').trim();
                    const nom = rawBenef.toUpperCase().replace(/\s+/g, '');
                    setValues((cur) => ({
                      ...cur,
                      asset_tag: `${prefix}-${soc}-${dept}-${nom}`,
                      ...(nomBeneficiaire.trim() && !String(cur.utilisateur_actuel || '').trim()
                        ? { utilisateur_actuel: nomBeneficiaire.trim() }
                        : {}),
                    }));
                  }}
                >
                  Générer Nom Machine
                </button>
              </div>
            </div>
          )}
          {userSuggestions.length > 0 && (
            <datalist id="asset-users-datalist">
              {userSuggestions.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          )}
          {definition.endpoint === '/affectations' && collaborators.length > 0 && (
            <datalist id="affectation-nom-datalist">
              {collaborators.map((c, idx) => (
                <option
                  key={`${c.nom}-${c.prenom}-${idx}`}
                  value={c.nom}
                  label={`${c.nom} ${c.prenom}${c.departement ? ` · ${c.departement}` : ''}${c.site ? ` (${c.site})` : ''}`}
                />
              ))}
            </datalist>
          )}
          <div className="create-fields">
            {fields.map((field) => (
              <label className={`create-field${field.type === 'textarea' ? ' field-wide' : ''}${field.type === 'checkbox' ? ' checkbox-field' : ''}`} key={field.name}>
                {field.type === 'checkbox' ? (
                  <><input type="checkbox" checked={Boolean(values[field.name])} onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.checked }))} /><span>{field.label}</span></>
                ) : (
                  <>
                    <span>{field.label}{field.required && <i> *</i>}</span>
                    {field.name === 'asset_id' && assetOptions.length > 0 ? (
                      <select
                        required={field.required}
                        value={String(values[field.name] ?? '')}
                        onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.value }))}
                      >
                        <option value="">-- Choisir un équipement ({assetOptions.length} dans le parc) --</option>
                        {assetOptions.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    ) : field.name === 'technicien_id' && techOptions.length > 0 ? (
                      <select
                        required={field.required}
                        value={String(values[field.name] ?? '')}
                        onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.value }))}
                      >
                        <option value="">-- Non assigné --</option>
                        {techOptions.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    ) : field.type === 'textarea' ? (
                      <textarea required={field.required} value={String(values[field.name] ?? '')} placeholder={field.placeholder} onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.value }))} />
                    ) : field.type === 'select' ? (
                      <select required={field.required} value={String(values[field.name] ?? '')} onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.value }))}>
                        {mode === 'edit' && values[field.name] && !field.options?.includes(String(values[field.name])) && (
                          <option value={String(values[field.name])}>{String(values[field.name])}</option>
                        )}
                        {(field.options ?? []).map((option) => <option value={option} key={option}>{option}</option>)}
                      </select>
                    ) : (
                      <input
                        type={field.type ?? 'text'}
                        required={field.required}
                        min={field.type === 'number' ? 0 : undefined}
                        step={field.type === 'number' ? 'any' : undefined}
                        list={
                          field.name === 'utilisateur_actuel' && userSuggestions.length > 0
                            ? 'asset-users-datalist'
                            : definition.endpoint === '/affectations' && field.name === 'nom' && collaborators.length > 0
                              ? 'affectation-nom-datalist'
                              : undefined
                        }
                        value={String(values[field.name] ?? '')}
                        placeholder={field.placeholder}
                        onChange={(event) => {
                          const nextVal = event.target.value;
                          setValues((current) => {
                            const updated: Record<string, string | boolean> = { ...current, [field.name]: nextVal };
                            if (definition.endpoint === '/affectations' && field.name === 'nom') {
                              const trimmed = nextVal.trim().toLowerCase();
                              const matches = collaborators.filter((c) => c.nom.toLowerCase() === trimmed);
                              if (matches.length === 1) {
                                const match = matches[0];
                                if (match.prenom) updated.prenom = match.prenom;
                                if (match.departement) updated.departement = match.departement;
                                if (match.site) updated.site = match.site;
                              }
                            }
                            return updated;
                          });
                        }}
                      />
                    )}
                  </>
                )}
              </label>
            ))}
          </div>
          {error && <div className="form-error" role="alert">{error}</div>}
          <div className="dialog-actions">
            <button type="button" className="button button-secondary" onClick={onClose} disabled={saving}>Annuler</button>
            <button className="button button-primary" disabled={saving}>{saving ? <span className="spinner" /> : mode === 'edit' ? <Pencil size={14} /> : <Plus size={14} />}{saving ? 'Enregistrement…' : mode === 'edit' ? 'Enregistrer' : 'Créer'}</button>
          </div>
        </form>
      </section>
    </div>
  );
}
