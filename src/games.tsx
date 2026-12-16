import "./games.css";
import "./roulette.css";
import "./bet-slots.css";
import { SlotsStage } from "./game-slots";
import { RouletteStage } from "./game-roulette";
import { CrapsStage } from "./game-craps";
import { BlackjackStage } from "./game-blackjack";
import { PokerStage, BaccaratStage } from "./game-poker-baccarat";
import { VideoPokerStage, KenoStage } from "./game-misc";
import type { StageProps } from "./game-shared";

export function GameStage(props: StageProps) {
  switch (props.table.game) {
    case "slots":
      return <SlotsStage {...props} />;
    case "roulette":
      return <RouletteStage {...props} />;
    case "craps":
      return <CrapsStage {...props} />;
    case "blackjack":
      return <BlackjackStage {...props} />;
    case "poker":
      return <PokerStage {...props} />;
    case "baccarat":
      return <BaccaratStage {...props} />;
    case "videopoker":
      return <VideoPokerStage {...props} />;
    case "keno":
      return <KenoStage {...props} />;
    default:
      return null;
  }
}
