import type { Context, Facts } from "../match";
import type { FieldReport, PageReport } from "../page/report";
import type { ResumeFile } from "../page/widgets";

export type Request =
  | { type: "fill"; facts: Facts; resume?: ResumeFile; context?: Context }
  | { type: "answer"; key: string; value: string }
  | { type: "reveal"; key: string };

export type Response =
  | { type: "filled"; report: PageReport; url: string }
  | { type: "answered"; field?: FieldReport }
  | { type: "revealed" };
