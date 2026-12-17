import { Link } from "react-router-dom";
import { BT } from "../../i18n/builder";
import type { DictStatus } from "./useBuilderDictionary";

/** Enquanto o dicionário baixa (1ª vez) ou se falhou: progresso, motivo e "Tentar novamente". */
export function DictionaryGate({
  status,
  onRetry,
}: {
  status: DictStatus;
  onRetry: () => void;
}) {
  if (status.state === "loading") {
    const pct = Math.round(status.progress * 100);
    return (
      <div className="wb-gate" role="status" aria-live="polite">
        <p>{pct > 0 && pct < 100 ? BT.dictProgress(pct) : BT.dictLoading}</p>
        <span className="wb-bag-bar" aria-hidden="true">
          <i style={{ width: `${pct}%` }} />
        </span>
      </div>
    );
  }
  if (status.state === "error")
    return (
      <div className="wb-gate error" role="alert">
        <p>
          {status.kind === "offline"
            ? BT.dictOffline
            : status.kind === "integrity"
              ? BT.dictCorrupt
              : BT.dictError}
        </p>
        <button type="button" className="button primary" onClick={onRetry}>
          {BT.retry}
        </button>
        <Link className="button" to="/">
          {BT.cancel}
        </Link>
      </div>
    );
  return null;
}
