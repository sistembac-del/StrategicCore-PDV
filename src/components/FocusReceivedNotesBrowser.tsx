import { useMemo, useState } from "react";
import { RefreshCcw, Search } from "lucide-react";
import {
  listFocusReceivedNfes,
  loadFocusReceivedNfeXml,
  lookupFocusReceivedNfe,
  type FocusReceivedNfe
} from "../lib/coreflowRepository";

const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

function noteCanImport(note: FocusReceivedNfe) {
  return note.situacao === "autorizada" && note.completa &&
    !["desconhecimento", "nao_realizada"].includes(note.manifestacao);
}

function mergeNotes(current: FocusReceivedNfe[], incoming: FocusReceivedNfe[]) {
  const byKey = new Map(current.map((note) => [note.chave, note]));
  for (const note of incoming) byKey.set(note.chave, note);
  return [...byKey.values()].sort((a, b) => b.versao - a.versao);
}

export function FocusReceivedNotesBrowser({
  empresaId,
  configured,
  onClear,
  onXml
}: {
  empresaId: string;
  configured?: boolean;
  onClear: () => void;
  onXml: (xml: string, chave: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [notes, setNotes] = useState<FocusReceivedNfe[]>([]);
  const [nextVersion, setNextVersion] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selectedKey, setSelectedKey] = useState("");
  const [searched, setSearched] = useState(false);

  const visible = useMemo(() => {
    const input = query.trim().toLocaleLowerCase();
    const digits = input.replace(/\D/g, "");
    const term = digits.length === 44 ? digits : input;
    if (!term) return notes;
    return notes.filter((note) =>
      note.chave.includes(term) || note.emitente.toLocaleLowerCase().includes(term) ||
      note.documentoEmitente.includes(term) || note.chave.slice(25, 34).includes(term)
    );
  }, [notes, query]);

  async function searchNotes() {
    if (busy) return;
    setBusy(true);
    setError("");
    setSelectedKey("");
    onClear();
    try {
      const digits = query.replace(/\D/g, "");
      if (digits.length === 44) {
        const result = await lookupFocusReceivedNfe(empresaId, digits);
        if (!result.note) throw new Error("NF-e não encontrada para esta empresa na Focus.");
        setNotes([result.note]);
        setNextVersion(null);
      } else {
        const result = await listFocusReceivedNfes(empresaId);
        setNotes(mergeNotes([], result.notes));
        setNextVersion(result.nextVersion);
      }
      setSearched(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao buscar notas recebidas.");
    } finally {
      setBusy(false);
    }
  }

  async function loadMore() {
    if (busy || nextVersion === null) return;
    setBusy(true);
    setError("");
    setSelectedKey("");
    onClear();
    try {
      const result = await listFocusReceivedNfes(empresaId, nextVersion);
      setNotes((current) => mergeNotes(current, result.notes));
      setNextVersion(result.nextVersion);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao carregar mais notas.");
    } finally {
      setBusy(false);
    }
  }

  async function selectNote(chave: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setSelectedKey("");
    onClear();
    try {
      const result = await loadFocusReceivedNfeXml(empresaId, chave);
      onXml(result.xml, chave);
      setSelectedKey(chave);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao abrir o XML da nota.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="received-notes">
      {configured === false && <p className="hint">O administrador precisa salvar o token de produção em Configurações Fiscais para consultar NF-e recebidas.</p>}
      <form className="received-notes-search" onSubmit={(event) => { event.preventDefault(); void searchNotes(); }}>
        <label>
          Buscar NF-e recebida
          <input type="search" value={query} onChange={(event) => {
            setQuery(event.target.value);
            if (selectedKey) { setSelectedKey(""); onClear(); }
          }} placeholder="Chave, número ou fornecedor" />
        </label>
        <button className="secondary-button compact" type="submit" disabled={busy}>
          <Search size={16} /> Buscar
        </button>
      </form>
      {error && <p className="received-notes-error" role="alert">{error}</p>}
      {searched && notes.length === 0 && !busy && <p className="empty-state">Nenhuma NF-e recebida encontrada para esta empresa.</p>}
      {notes.length > 0 && (
        <div className="received-notes-list">
          {visible.map((note) => (
            <div className="received-note-row" key={note.chave}>
              <div className="received-note-details">
                <strong>{note.emitente || "Emitente não informado"}</strong>
                <span>{note.dataEmissao ? new Date(note.dataEmissao).toLocaleDateString("pt-BR") : "Data não informada"} · {currency.format(note.valorTotal)} · NF-e {note.chave.slice(25, 34).replace(/^0+/, "") || "0"}</span>
                <small>{note.chave}</small>
              </div>
              <div className="received-note-action">
                <span className={`badge ${noteCanImport(note) ? "success" : "warning"}`}>
                  {note.situacao !== "autorizada" ? "Não autorizada" :
                    ["desconhecimento", "nao_realizada"].includes(note.manifestacao) ? "Operação não confirmada" :
                      note.completa ? "XML disponível" : "Somente resumo"}
                </span>
                <button className="secondary-button compact" type="button" disabled={busy || !noteCanImport(note)} onClick={() => void selectNote(note.chave)}>
                  {selectedKey === note.chave ? "Selecionada" : "Conferir itens"}
                </button>
              </div>
            </div>
          ))}
          {visible.length === 0 && <p className="empty-state">Nenhuma nota encontrada nas páginas carregadas.</p>}
        </div>
      )}
      {nextVersion !== null && (
        <button className="secondary-button compact" type="button" disabled={busy} onClick={() => void loadMore()}>
          <RefreshCcw size={16} /> Carregar mais notas
        </button>
      )}
    </div>
  );
}
