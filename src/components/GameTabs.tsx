import type { ReactNode } from "react";
import { Segmented, SegmentedButton } from "konsta/react";

export type GameTab<T extends string> = {
  id: T;
  label: ReactNode;
  icon?: ReactNode;
  /** Número no canto da aba (pedidos de amizade, conquistas prontas). */
  badge?: number;
  badgeLabel?: string;
};

/**
 * Abas únicas do jogo (Perfil, Duelo, Loja, Presentes): pílula do Konsta UI com o
 * destaque que desliza até a aba escolhida. Cores e espaços em styles/ui.css.
 */
export function GameTabs<T extends string>({
  tabs,
  value,
  onChange,
  ariaLabel,
  panelId,
  idPrefix,
  className = "",
}: {
  tabs: readonly GameTab<T>[];
  value: T;
  onChange: (id: T) => void;
  ariaLabel?: string;
  panelId?: string;
  idPrefix?: string;
  className?: string;
}) {
  return (
    <Segmented
      strong
      rounded
      className={`game-tabs ${className}`.trim()}
      role="tablist"
      aria-label={ariaLabel}
    >
      {tabs.map((tab) => {
        const active = tab.id === value;
        return (
          <SegmentedButton
            key={tab.id}
            type="button"
            role="tab"
            id={idPrefix ? `${idPrefix}-${tab.id}` : undefined}
            aria-selected={active}
            aria-controls={panelId}
            active={active}
            className="game-tab"
            onClick={() => onChange(tab.id)}
          >
            {tab.icon}
            <span className="game-tab-label">{tab.label}</span>
            {!!tab.badge && (
              <span className="game-tab-badge" aria-label={tab.badgeLabel}>
                {tab.badge}
              </span>
            )}
          </SegmentedButton>
        );
      })}
    </Segmented>
  );
}
