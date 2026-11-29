import type { QA } from "../data/quizBank";
import { quizMission } from "../data/quizInvestigations";
import { FONT } from "../ui/theme";
import { ChoiceGameScene, GameCfg, Round, withAnswer } from "./ChoiceGameScene";




export class QuizScene extends ChoiceGameScene {
  protected readonly cfg: GameCfg = {
    title: "Brain Quiz 🧠",
    subtitle: "Recall a fact, read a field log and test an idea.",
    bg: 0x064e3b,
    palette: "quiz",
    end: "Quiz Champion!",
    best: "quiz", rounds: 12,
  };

  /** The shuffled questions for this session, so none repeats. */
  private order: QA[] = [];
  private next = 0;

  constructor() {
    super("Quiz");
  }

  init(): void {
    super.init();
    this.order = [];
    this.next = 0;
  }

  protected makeRound(tier: 0 | 1): Round {
    if (this.order.length === 0) this.order = quizMission(tier);
    const [emoji, question, right, wrong, fact] = this.order[this.next++ % this.order.length];
    const { options, correct } = withAnswer(right, wrong);
    return {
      prompt: question,
      visual: () => [this.add.text(480, 178, emoji, { fontFamily: FONT, fontSize: this.next > 4 && this.next <= 8 ? "28px" : "44px" }).setOrigin(0.5)],
      options,
      correct,
      explain: `💡 ${fact}`,
      w: 400,
      fontSize: 22,
    };
  }
}
