import { answerField, fillPage } from "./fill";
(window as unknown as { __autofill: unknown }).__autofill = { fillPage, answerField };
