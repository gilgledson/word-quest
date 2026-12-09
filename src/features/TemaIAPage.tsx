import { useEffect, useState } from "react";
import { AnimatePresence } from "motion/react";
import { useNavigate } from "react-router-dom";
import {
  Check,
  Flag,
  Play,
  Plus,
  Sparkles,
  Swords,
  Trash2,
  WandSparkles,
} from "lucide-react";
import { BottomSheet } from "../components/BottomSheet";
import { CoinIcon } from "../components/CoinIcon";
import { RewardedButton } from "../components/RewardedButton";
import {
  TEMA_IA_PRICE,
  TEMA_IA_SIZES,
  TEMA_MAX_CHARS,
  limparTema,
  type TemaIA,
  type TemaIASize,
} from "../game/temaIA";
import { temaIAT as t } from "../i18n/temaIA";
import { onlineAvailable } from "../services/online";
import { track } from "../services/telemetry";
import {
  apagarTema,
  criarTema,
  denunciarTema,
  ganharGratis,
  gradeParaJogar,
  limparCriacao,
  marcarVisto,
  temGratis,
  temasDoIdioma,
  useTemasIA,
  videoGratisDisponivel,
  type Motivo,
  type TemaErro,
  restantesHoje,
  marcarHomeVisto,
} from "../services/temaIA";
import { usePlayer } from "../stores/player";

const ERROS: Record<TemaErro, () => string> = {
  limite: () => t.errLimit,
  verificacao: () => t.errCheck,
  offline: () => t.errOffline,
  falha: () => t.errFail,
  grade: () => t.errGrid,
};

/**
 * Crie seu tema: o jogador digita um tema, a IA cria as palavras e as pistas e o app monta um
 * tabuleiro só dele. A criação continua se ele sair da tela (o aviso de pronto aparece em qualquer
 * tela). Os temas criados ficam em "Meus temas" e podem ser jogados de novo de graça, com um
 * tabuleiro novo a cada partida, contra um rival do jogo ou com um amigo.
 */
export function TemaIAPage() {
  const navigate = useNavigate();
  const coins = usePlayer((s) => s.player.coins);
  const store = useTemasIA();
  const temas = temasDoIdioma(store.temas);
  const criacao = store.criacao;
  const [texto, setTexto] = useState("");
  const [size, setSize] = useState<TemaIASize>("6x6");
  const [aviso, setAviso] = useState("");
  const [denuncia, setDenuncia] = useState<TemaIA | null>(null);
  const gratis = temGratis(store);
  const restam = restantesHoje(store);
  const esgotou = restam === 0;
  const criando = criacao?.status === "criando";
  const pronto =
    criacao?.status === "pronto"
      ? store.temas.find((x) => x.id === criacao.temaId)
      : undefined;
  // Nesta tela o aviso de pronto é o próprio card: o aviso das outras telas não aparece.
  useEffect(() => {
    if (criacao?.status === "pronto" && !criacao.visto) marcarVisto();
  }, [criacao]);
  useEffect(() => {
    track("tema_ia_open");
    marcarHomeVisto();
  }, []);
  const pedido = limparTema(texto);
  const curto = pedido.length < 2;
  const faltam = gratis ? 0 : Math.max(0, TEMA_IA_PRICE - coins);
  const criar = (tema = pedido, tamanho = size) => {
    if (tema.length < 2) {
      setAviso(t.errShort);
      return;
    }
    setAviso("");
    void criarTema(tema, tamanho).catch(() => {});
  };
  const jogar = (tema: TemaIA, nova: boolean) => {
    const id = gradeParaJogar(tema.id, size, nova);
    if (!id) {
      setAviso(t.errGrid);
      return;
    }
    track("tema_ia_play", { replay: nova ? 1 : 0, size });
    if (criacao?.status === "pronto") limparCriacao();
    navigate(`/play/${id}`);
  };
  const comAmigo = (tema: TemaIA) => {
    track("tema_ia_friend");
    if (criacao?.status === "pronto") limparCriacao();
    navigate(`/online/nova?temaIA=${encodeURIComponent(tema.id)}`);
  };
  return (
    <>
      <div className="page-heading">
        <span className="eyebrow">{t.eyebrow}</span>
        <h1>{t.title}</h1>
      </div>
      <div className="page-scroll tema-ia-scroll">
        {criando ? (
          <section className="online-card tema-ia-status" aria-live="polite">
            <span className="tema-ia-spinner" aria-hidden="true">
              <WandSparkles size={34} />
            </span>
            <h2>{t.creatingTitle}</h2>
            <p className="tema-ia-pedido">“{criacao.pedido}”</p>
            <p>{t.creatingSub}</p>
            <p className="online-hint">{t.creatingAway}</p>
          </section>
        ) : criacao?.status === "erro" ? (
          <section className="online-card tema-ia-status" role="alert">
            <h2>{t.title}</h2>
            <p>
              {criacao.erro === "falha" && criacao.gratis
                ? t.errFailFree
                : ERROS[criacao.erro]()}
            </p>
            {criacao.erro !== "limite" && (
              <button
                type="button"
                className="button primary"
                disabled={
                  !criacao.gratis && !temGratis(store) && coins < TEMA_IA_PRICE
                }
                onClick={() => criar(criacao.pedido, criacao.size)}
              >
                {t.tryAgain}
              </button>
            )}
            <button
              type="button"
              className="button online-ghost"
              onClick={limparCriacao}
            >
              {t.close}
            </button>
          </section>
        ) : pronto ? (
          <section className="online-card tema-ia-status tema-ia-pronto">
            <span className="tema-ia-badge" aria-hidden="true">
              <Sparkles size={30} />
            </span>
            <h2>{t.readyTitle}</h2>
            <p className="tema-ia-nome">{pronto.nome}</p>
            {pronto.aviso && <p className="tema-ia-aviso">{pronto.aviso}</p>}
            <button
              type="button"
              className="button primary"
              onClick={() => jogar(pronto, false)}
            >
              <Play size={18} fill="currentColor" aria-hidden="true" /> {t.play}
            </button>
            {onlineAvailable() && (
              <button
                type="button"
                className="button online-ghost"
                onClick={() => comAmigo(pronto)}
              >
                <Swords size={18} aria-hidden="true" /> {t.playFriend}
              </button>
            )}
            <button
              type="button"
              className="tema-ia-link"
              onClick={() => setDenuncia(pronto)}
            >
              <Flag size={14} aria-hidden="true" /> {t.report}
            </button>
          </section>
        ) : (
          <section className="online-card tema-ia-form" aria-label={t.title}>
            <h2 id="tema-ia-ask">{t.ask}</h2>
            <label className="tema-ia-input">
              <WandSparkles size={24} aria-hidden="true" />
              <input
                type="text"
                value={texto}
                maxLength={TEMA_MAX_CHARS}
                placeholder={t.placeholder}
                aria-label={t.inputLabel}
                enterKeyHint="go"
                onChange={(e) => setTexto(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !faltam) criar();
                }}
              />
            </label>
            <h3>{t.ideas}</h3>
            <div className="tema-ia-ideas">
              {t.ideaList.map((idea) => (
                <button
                  key={idea}
                  type="button"
                  className={pedido === idea ? "selected" : ""}
                  onClick={() => setTexto(idea)}
                >
                  {idea}
                </button>
              ))}
            </div>
            <h3 id="tema-ia-size">{t.size}</h3>
            <div
              className="tema-ia-sizes"
              role="radiogroup"
              aria-labelledby="tema-ia-size"
            >
              {TEMA_IA_SIZES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  role="radio"
                  aria-checked={size === s.id}
                  className={size === s.id ? "selected" : ""}
                  onClick={() => setSize(s.id)}
                >
                  {size === s.id && <Check size={18} aria-hidden="true" />}
                  {s.id === "6x6" ? t.size6 : t.size7}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="button primary tema-ia-create"
              disabled={curto || faltam > 0 || esgotou}
              onClick={() => criar()}
            >
              {gratis ? (
                t.createFree
              ) : (
                <>
                  {t.create} · <CoinIcon size={20} /> {TEMA_IA_PRICE}
                </>
              )}
            </button>
            {faltam > 0 && !curto && !esgotou && (
              <p className="online-hint">{t.short(faltam)}</p>
            )}
            {restam !== undefined && (
              <p className="online-hint tema-ia-left">
                {esgotou ? t.errLimit : t.left(restam)}
              </p>
            )}
            {gratis ? (
              <p className="online-hint tema-ia-free-ok">{t.freeReady}</p>
            ) : (
              videoGratisDisponivel(store) && (
                <RewardedButton
                  place="tema_ia"
                  coins={0}
                  label={t.free}
                  className="button rewarded-button tema-ia-video"
                  onResult={(o) => o.earned && ganharGratis()}
                />
              )
            )}
            {aviso && (
              <p className="online-error" role="alert">
                {aviso}
              </p>
            )}
          </section>
        )}

        {temas.length > 0 && (
          <section className="tema-ia-mine" aria-labelledby="tema-ia-mine">
            <h2 id="tema-ia-mine">{t.mine}</h2>
            <p className="online-hint">{t.mineSub}</p>
            <ul>
              {temas.map((tema) => (
                <li key={tema.id} className="tema-ia-row">
                  <span className="tema-ia-icon" aria-hidden="true">
                    <Sparkles size={24} />
                  </span>
                  <span className="tema-ia-info">
                    <b>{tema.nome}</b>
                    <small>
                      {tema.aviso
                        ? t.adapted
                        : t.matches(store.partidas[tema.id] ?? 0)}
                    </small>
                  </span>
                  <span className="tema-ia-tag">{t.freeTag}</span>
                  <span className="tema-ia-actions">
                    <button
                      type="button"
                      className="button primary"
                      aria-label={t.playTheme(tema.nome)}
                      disabled={criando}
                      onClick={() => jogar(tema, true)}
                    >
                      {t.play}{" "}
                      <Play size={16} fill="currentColor" aria-hidden="true" />
                    </button>
                    {onlineAvailable() && (
                      <button
                        type="button"
                        className="tema-ia-mini"
                        aria-label={t.friendTheme(tema.nome)}
                        onClick={() => comAmigo(tema)}
                      >
                        <Swords size={18} aria-hidden="true" />
                      </button>
                    )}
                    <button
                      type="button"
                      className="tema-ia-mini"
                      aria-label={t.reportTheme(tema.nome)}
                      onClick={() => setDenuncia(tema)}
                    >
                      <Flag size={18} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="tema-ia-mini"
                      aria-label={t.removeTheme(tema.nome)}
                      onClick={() => apagarTema(tema.id)}
                    >
                      <Trash2 size={18} aria-hidden="true" />
                    </button>
                  </span>
                </li>
              ))}
            </ul>
            {(pronto || criacao?.status === "erro") && (
              <button
                type="button"
                className="button tema-ia-new"
                onClick={limparCriacao}
              >
                <Plus size={20} aria-hidden="true" /> {t.newTheme}
              </button>
            )}
          </section>
        )}
        <p className="tema-ia-note">{t.aiNote}</p>
      </div>
      <AnimatePresence>
        {denuncia && (
          <ReportSheet tema={denuncia} onClose={() => setDenuncia(null)} />
        )}
      </AnimatePresence>
    </>
  );
}

/** Denúncia de um tema: motivo, texto opcional e envio (a Play exige isso para conteúdo de IA). */
export function ReportSheet({
  tema,
  puzzleId,
  onClose,
}: {
  tema: TemaIA;
  puzzleId?: string;
  onClose: () => void;
}) {
  const [motivo, setMotivo] = useState<Motivo>("errada");
  const [texto, setTexto] = useState("");
  const [estado, setEstado] = useState<"" | "enviando" | "ok" | "falha">("");
  const opcoes: [Motivo, string][] = [
    ["errada", t.reportWrong],
    ["impropria", t.reportImproper],
    ["outro", t.reportOther],
  ];
  const enviar = async () => {
    setEstado("enviando");
    try {
      await denunciarTema(tema, motivo, texto, puzzleId);
      setEstado("ok");
    } catch {
      setEstado("falha");
    }
  };
  return (
    <BottomSheet
      title={t.reportTitle}
      onClose={onClose}
      className="tema-ia-report"
    >
      {estado === "ok" ? (
        <>
          <p role="status">{t.reportThanks}</p>
          <button type="button" className="button primary" onClick={onClose}>
            {t.close}
          </button>
        </>
      ) : (
        <>
          <p>
            <b>{tema.nome}</b> · {t.reportAsk}
          </p>
          <div
            className="tema-ia-motivos"
            role="radiogroup"
            aria-label={t.reportAsk}
          >
            {opcoes.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={motivo === id}
                className={motivo === id ? "selected" : ""}
                onClick={() => setMotivo(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <textarea
            value={texto}
            maxLength={300}
            rows={3}
            placeholder={t.reportDetails}
            aria-label={t.reportDetails}
            onChange={(e) => setTexto(e.target.value)}
          />
          {estado === "falha" && (
            <p className="online-error" role="alert">
              {t.reportFail}
            </p>
          )}
          <button
            type="button"
            className="button primary"
            disabled={estado === "enviando"}
            onClick={() => void enviar()}
          >
            <Flag size={18} aria-hidden="true" /> {t.reportSend}
          </button>
        </>
      )}
    </BottomSheet>
  );
}

/**
 * Aviso de tema pronto nas outras telas (a criação leva uns 30 s e o jogador pode sair). Fica no
 * Layout; some ao tocar (vai para o tema) ou ao fechar.
 */
export function TemaIABanner({ hidden }: { hidden: boolean }) {
  const navigate = useNavigate();
  const criacao = useTemasIA((s) => s.criacao);
  const tema = useTemasIA((s) =>
    criacao?.status === "pronto"
      ? s.temas.find((x) => x.id === criacao.temaId)
      : undefined,
  );
  if (hidden || criacao?.status !== "pronto" || criacao.visto || !tema)
    return null;
  return (
    <div className="tema-ia-banner" role="status">
      <Sparkles size={20} aria-hidden="true" />
      <span>{t.readyBanner(tema.nome)}</span>
      <button
        type="button"
        className="button primary"
        onClick={() => {
          marcarVisto();
          navigate("/casual/tema");
        }}
      >
        {t.play}
      </button>
    </div>
  );
}
