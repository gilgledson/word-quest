import { useState } from "react";
import { ArrowLeft, Check, Lightbulb, Pointer, Shuffle } from "lucide-react";
import { BottomSheet } from "../components/BottomSheet";
import { OpponentAvatar } from "../components/OpponentAvatar";
import { avatarOf } from "../game/avatars";
import { howtoText as t } from "../i18n/howto";
import { MT } from "../i18n/match";
import { usePlayer } from "../stores/player";

const PAGES = 4;

/**
 * "Como jogar": as regras do duelo em cartões com as peças do próprio jogo, abertos nos Ajustes do
 * Perfil. Referência: docs/referencias/como-jogar-chatgpt.png. Os desenhos ficam escondidos do
 * leitor de tela; o título e as frases de cada cartão já dizem a regra.
 * Em páginas com "Próximo", sem rolar (pedido do dono, 26/12/2026): todas ocupam o mesmo lugar, então
 * a folha tem a altura da maior e o botão não muda de lugar entre um toque e outro.
 */
export function HowToPlay({ onClose }: { onClose: () => void }) {
  const avatar = usePlayer((s) => s.player.avatar);
  const letters = [...t.answer];
  const [page, setPage] = useState(0);
  const last = page === PAGES - 1;
  return (
    <BottomSheet
      title={t.title}
      onClose={onClose}
      className="howto-sheet"
      footer={
        <footer className="howto-foot">
          <p className="howto-dots" role="status">
            <span className="sr-only">{t.page(page + 1, PAGES)}</span>
            {Array.from({ length: PAGES }, (_, i) => (
              <i key={i} data-on={i === page} />
            ))}
          </p>
          {page > 0 && (
            <button
              type="button"
              className="howto-back"
              aria-label={t.back}
              onClick={() => setPage(page - 1)}
            >
              <ArrowLeft size={24} strokeWidth={3} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            className="primary howto-ok"
            onClick={() => (last ? onClose() : setPage(page + 1))}
          >
            {last ? t.ok : t.next}
          </button>
        </footer>
      }
    >
      <div className="howto-page" data-active={page === 0}>
        <section className="howto-card">
          <h3>{t.readClue}</h3>
          <div className="howto-word">
            <span className="howto-clue to-right">{t.clue}</span>
            {letters.map((letter, i) => (
              <span key={i} className="howto-cell mine" aria-hidden="true">
                {letter}
              </span>
            ))}
          </div>
        </section>
        <section className="howto-card">
          <h3>
            {t.place} <Check size={20} strokeWidth={4} aria-hidden="true" />
          </h3>
          <div className="howto-bank" aria-hidden="true">
            {letters.map((letter, i) => (
              <span key={i} className="howto-tile">
                {letter}
              </span>
            ))}
            <span className="howto-confirm">
              <Check strokeWidth={3.5} />
            </span>
          </div>
        </section>
      </div>
      <div className="howto-page" data-active={page === 1}>
        <section className="howto-card">
          <h3>{t.points}</h3>
          <ul className="howto-points">
            <li>
              <span className="howto-example" aria-hidden="true">
                <i className="howto-cell mine">{letters[0]}</i>
              </span>
              <span>{t.right}</span>
              <b className="good">+1</b>
            </li>
            <li>
              <span className="howto-example" aria-hidden="true">
                <i className="howto-cell wrong">B</i>
              </span>
              <span>{t.wrong}</span>
              <b className="bad">−1</b>
            </li>
            <li>
              <span className="howto-example" aria-hidden="true">
                <i className="howto-cell mult-2">2×</i>
                <i className="howto-cell mult-3">3×</i>
              </span>
              <span className="howto-closed">
                {t.mult} <b className="good">{t.multPoints}</b>
              </span>
            </li>
            <li>
              <span className="howto-example closed" aria-hidden="true">
                {letters.map((letter, i) => (
                  <i key={i} className="howto-cell mine">
                    {letter}
                  </i>
                ))}
              </span>
              <span className="howto-closed">
                {t.word} <b className="good">{t.wordPoints}</b>
              </span>
            </li>
          </ul>
        </section>
      </div>
      <div className="howto-page" data-active={page === 2}>
        <section className="howto-card">
          <h3>{t.help}</h3>
          <ul className="howto-help">
            <li>
              <span className="howto-tool" aria-hidden="true">
                <Shuffle />
              </span>
              <span>
                <b>{MT.swap}</b> {t.swap}
              </span>
            </li>
            <li>
              <span className="howto-tool" aria-hidden="true">
                <Lightbulb />
              </span>
              <span>
                <b>{MT.hintButton}</b> {t.hint}
              </span>
            </li>
            <li>
              <span className="howto-tile joker" aria-hidden="true">
                ★
              </span>
              <span>
                <b>{t.joker}</b> {t.jokerDoes}
              </span>
            </li>
          </ul>
        </section>
      </div>
      <div className="howto-page" data-active={page === 3}>
        <section className="howto-card howto-cross">
          <h3>{t.cross}</h3>
          {/* A casa do cruzamento fica vazia: é nela que o toque escolhe entre as duas pistas. */}
          <div className="howto-grid" aria-hidden="true">
            <span className="howto-clue to-down" />
            <span className="howto-clue to-right" />
            <span className="howto-cell crossing">
              <Pointer size={30} strokeWidth={2.2} />
            </span>
            <span className="howto-cell across">{t.answer[1]}</span>
            <span className="howto-cell down">{t.crossing[1]}</span>
          </div>
        </section>
        <section className="howto-card">
          <h3>{t.win}</h3>
          <div className="howto-score" aria-hidden="true">
            <span className="howto-side">
              <OpponentAvatar opponent={avatarOf(avatar)} size={50} />
              <b>24</b>
            </span>
            <span className="howto-vs">VS</span>
            <span className="howto-side theirs">
              <b>18</b>
              <OpponentAvatar opponent={{ id: "bolota" }} size={50} />
            </span>
          </div>
        </section>
      </div>
    </BottomSheet>
  );
}
