import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, ExternalLink, RefreshCw, Search, X } from "lucide-react";
import "../styles/fiscal-catalog.css";
import {
  catalogAllowsSelection, cestCandidates, cestMatchesNcm, codeDigits, FISCAL_CATALOG_VERSION, loadFiscalCatalog, productNcmChange, searchCatalog,
  type CatalogKind, type FiscalCatalog, type ProductFiscalFields as FiscalValues
} from "../lib/fiscalCatalog";

function useCatalog(kind: CatalogKind, enabled = true) {
  const [catalog, setCatalog] = useState<FiscalCatalog | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    setError("");
    loadFiscalCatalog(kind).then((data) => { if (active) setCatalog(data); })
      .catch(() => { if (active) setError("Catálogo indisponível. Consulta não realizada."); });
    return () => { active = false; };
  }, [kind, enabled, attempt]);
  return { catalog, error, retry: () => setAttempt((value) => value + 1) };
}

function CatalogField({ kind, label, value, onChange, ncm, autoOpenCest = true }: {
  kind: "ncm" | "cfop" | "cest"; label: string; value: string; onChange: (value: string) => void; ncm?: string; autoOpenCest?: boolean;
}) {
  const id = useId();
  const completeNcm = codeDigits(ncm ?? "").length === 8;
  const [open, setOpen] = useState(kind === "cest" && completeNcm && autoOpenCest);
  const [query, setQuery] = useState("");
  const [pendingCode, setPendingCode] = useState("");
  const [visibleCount, setVisibleCount] = useState(20);
  const inputRef = useRef<HTMLInputElement>(null);
  const confirmationRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!pendingCode) return;
    confirmationRef.current?.focus({ preventScroll: true });
    confirmationRef.current?.scrollIntoView({ block: "nearest" });
  }, [pendingCode]);
  const { catalog, error, retry } = useCatalog(kind, open || Boolean(value));
  const codeLength = { ncm: 8, cfop: 4, cest: 7 }[kind];
  const selected = catalog?.entries?.find((entry) => entry.code === value);
  const date = new Date();
  const today = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const matches = useMemo(() => kind === "cest"
    ? cestCandidates(catalog?.entries ?? [], ncm ?? "", today, query)
    : searchCatalog(catalog?.entries ?? [], query, { date: today }), [catalog, query, today, kind, ncm]);
  const results = matches.slice(0, visibleCount);
  const pendingEntry = matches.find((entry) => entry.code === pendingCode);
  const canSelect = catalog ? catalogAllowsSelection(catalog) : false;
  function close() { setOpen(false); setPendingCode(""); inputRef.current?.focus(); }

  return <div className="fiscal-catalog-field">
    <label htmlFor={id}>{label}</label>
    <div className="fiscal-code-control">
      <input id={id} ref={inputRef} inputMode="numeric" pattern={`[0-9]{${codeLength}}`}
        title={`${label}: ${codeLength} dígitos`} value={value} onChange={(event) => { setPendingCode(""); onChange(codeDigits(event.target.value).slice(0, codeLength)); }}
        aria-describedby={`${id}-status`} />
      <button type="button" className="icon-button" title={`Consultar ${label}`} aria-label={`Consultar ${label}`}
        disabled={kind === "cest" && !completeNcm} aria-expanded={open} aria-controls={`${id}-lookup`}
        onClick={() => { setQuery(kind === "cest" ? "" : value); setPendingCode(""); setVisibleCount(20); setOpen(!open); }}><Search size={18} /></button>
    </div>
    <div id={`${id}-status`} className="fiscal-field-status" aria-live="polite">
      {selected && <span>{kind === "ncm" ? selected.context : selected.description}</span>}
      {kind === "cest" && value && <span className="fiscal-warning">Referência CEST pendente de revisão.</span>}
      {kind === "cest" && !completeNcm && <span>NCM incompleto: consulta CEST indisponível.</span>}
      {kind === "cest" && selected && completeNcm && !cestMatchesNcm(selected, ncm ?? "") && <span className="fiscal-warning">CEST informado sem correspondência com este NCM na referência.</span>}
      {value.length === codeLength && catalog && !selected && <span className="fiscal-warning">Código não localizado nesta referência.</span>}
    </div>
    {open && <section id={`${id}-lookup`} className="fiscal-lookup" aria-label={`Consulta ${label}`}>
      <div className="fiscal-lookup-toolbar">
        <input autoFocus={kind !== "cest"} aria-label={`Buscar ${label} por código ou descrição`} placeholder="Código ou descrição" value={query}
          onChange={(event) => { setQuery(event.target.value); setPendingCode(""); setVisibleCount(20); }} onKeyDown={(event) => {
            if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); }
            if (event.key === "Enter") event.preventDefault();
          }} />
        <button type="button" className="icon-button" title="Fechar consulta" aria-label={`Fechar consulta ${label}`} onClick={close}><X size={18} /></button>
      </div>
      {kind === "cest" && <p className="fiscal-cest-summary" aria-live="polite">NCM {ncm}{catalog ? ` · ${matches.length} candidato(s) CEST` : ""}</p>}
      {kind === "cfop" && <p className="fiscal-warning">Referência CONFAZ. Tabela técnica de setembro/2026 pendente de conferência.</p>}
      {kind === "cest" && <p className="fiscal-warning">Referência CEST em revisão. Correspondência por NCM não confirma a aplicabilidade à descrição, segmento e UF.</p>}
      {kind === "cest" && pendingEntry && <div ref={confirmationRef} tabIndex={-1} className="fiscal-cest-confirmation" role="group" aria-label="Confirmar referência CEST">
        <strong>CEST {pendingEntry.code}</strong><span>{pendingEntry.description}</span>
        <small>{pendingEntry.segment}</small>
        <p>A confirmação preenche apenas o código de referência, sem validar o enquadramento tributário.</p>
        <div className="fiscal-confirm-actions">
          <button type="button" className="secondary-button compact" onClick={() => setPendingCode("")}>Voltar</button>
          <button type="button" className="primary-button compact" onClick={() => { onChange(pendingEntry.code); close(); }}><Check size={16} />Confirmar referência</button>
        </div>
      </div>}
      {error ? <div role="status" className="fiscal-catalog-error">{error}<button type="button" className="icon-button" title="Tentar novamente" aria-label={`Recarregar ${label}`} onClick={retry}><RefreshCw size={16} /></button></div>
        : !catalog ? <p role="status">Carregando catálogo...</p>
          : <><ul className="fiscal-results" aria-label={`Resultados ${label}`}>
            {results.map((entry) => <li key={entry.code}>
              <button type="button" disabled={kind !== "cest" && !canSelect}
                aria-pressed={kind === "cest" ? pendingCode === entry.code : undefined}
                onClick={() => { if (kind === "cest") setPendingCode(entry.code); else { onChange(entry.code); close(); } }}>
                <strong>{entry.code}</strong><span>{entry.description}</span>
                {(entry.context || entry.segment) && <small>{entry.context || entry.segment}</small>}
              </button>
            </li>)}
          </ul>{!results.length && <p role="status">{kind === "cest" ? (query ? "Nenhum candidato corresponde ao filtro para este NCM." : "Nenhum CEST encontrado para este NCM nesta referência. Isso não confirma dispensa de CEST.") : "Nenhum resultado nesta referência."}</p>}
          {matches.length > visibleCount && <button type="button" className="secondary-button compact" onClick={() => setVisibleCount((count) => count + 20)}><ChevronDown size={16} />Mais resultados</button>}
          <p className="fiscal-source"><span>Base {FISCAL_CATALOG_VERSION.split("-").reverse().join("/")} · {kind === "cest" ? `${results.length} de ${matches.length} candidatos` : "até 20 resultados"}</span>
            <a href={catalog.source.url} target="_blank" rel="noreferrer">Fonte oficial <ExternalLink size={12} /></a></p></>}
    </section>}
  </div>;
}

export function ProductFiscalFields({ value, onChange, autoOpenCest = true }: { value: FiscalValues; onChange: (patch: Partial<FiscalValues>) => void; autoOpenCest?: boolean }) {
  const { catalog, error, retry } = useCatalog("situacoes");
  const id = useId();
  function select(field: "origem" | "cst" | "csosn", label: string) {
    const selected = catalog?.[field]?.find((entry) => entry.code === value[field]);
    return <div className="fiscal-select-field"><label htmlFor={`${id}-${field}`}>{label}</label>
      <select id={`${id}-${field}`} aria-describedby={`${id}-${field}-description`} value={value[field]} disabled={!catalog} onChange={(event) => {
        const patch: Partial<FiscalValues> = { [field]: event.target.value };
        if (field === "cst" && event.target.value) patch.csosn = "";
        if (field === "csosn" && event.target.value) patch.cst = "";
        onChange(patch);
      }}>
        <option value="">{catalog ? "Não informado" : error ? "Indisponível" : "Carregando..."}</option>
        {value[field] && !catalog?.[field]?.some((entry) => entry.code === value[field])
          && <option value={value[field]}>{value[field]} · fora da referência</option>}
        {catalog?.[field]?.map((entry) => <option key={entry.code} value={entry.code}>{entry.code === value[field] ? entry.code : `${entry.code} · ${entry.description}`}</option>)}
      </select>
      <span id={`${id}-${field}-description`} className="fiscal-field-status">{selected?.description}</span>
    </div>;
  }
  return <fieldset className="product-fiscal-fields">
    <legend>Dados fiscais do produto</legend>
    <CatalogField kind="ncm" label="NCM" value={value.ncm} onChange={(ncm) => onChange(productNcmChange(value, ncm))} />
    <CatalogField kind="cfop" label="CFOP de saída" value={value.cfop} onChange={(cfop) => onChange({ cfop })} />
    <CatalogField key={value.ncm} kind="cest" label="CEST" value={value.cest} ncm={value.ncm} autoOpenCest={autoOpenCest} onChange={(cest) => onChange({ cest })} />
    {select("origem", "Origem da mercadoria")}
    <div className="fiscal-select-grid">{select("csosn", "CSOSN")}{select("cst", "CST do ICMS")}</div>
    {error && <div role="status" className="fiscal-catalog-error">{error}<button type="button" className="icon-button" aria-label="Recarregar situações fiscais" title="Tentar novamente" onClick={retry}><RefreshCw size={16} /></button></div>}
    <p className="fiscal-warning">Enquadramento fiscal sujeito à revisão contábil. NCM não determina CFOP, CST/CSOSN ou alíquotas.</p>
    {catalog && <div className="fiscal-source"><small>Referências de 25/09/2026</small><a href={catalog.source.url} target="_blank" rel="noreferrer">CONFAZ <ExternalLink size={12} /></a></div>}
  </fieldset>;
}
