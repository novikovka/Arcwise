export type AssetClass =
  "stocks" | "bonds" | "funds" | "cash" | "currency" | "metals" | "pds" | "dfa";
export type SecurityAssetClass = "stocks" | "bonds" | "funds";
export type AccountType =
  "broker" | "iis" | "smart" | "currency" | "metal" | "pds";
export type MetalCode = "XAU" | "XAG" | "XPT" | "XPD";
export type OperationType =
  "BUY" | "SELL" | "DEPOSIT" | "WITHDRAWAL" | "DIVIDEND" | "COUPON";
export interface Account {
  id: string;
  user_id: string;
  name: string;
  broker_label: string;
  account_type: AccountType;
  currency?: string;
  metal_code?: MetalCode | null;
  valuation_price_rub?: string | null;
  valuation_as_of?: string | null;
  valuation_source?: string;
  is_demo: boolean;
  cover_id: AccountCoverId;
  created_at: string;
}
export type AccountCoverId =
  | "teal-blue"
  | "violet"
  | "sky"
  | "emerald"
  | "rose"
  | "graphite"
  | "sunshine"
  | "coral"
  | "leaf";
export type AssistantModelId = "deepseek-flash" | "deepseek-v4-pro";
export type DecisionMood = "по плану" | "сомневаюсь" | "тревожно";
export interface Operation {
  id: string;
  user_id: string;
  account_id: string;
  type: OperationType;
  secid: string | null;
  occurred_at: string;
  quantity: number | null;
  price_rub: string | null;
  amount_rub: string | null;
  fee_rub: string;
  note: string;
  mood?: DecisionMood | null;
  created_at: string;
  client_request_id: string;
}
export interface Instrument {
  secid: string;
  title: string;
  asset_class: SecurityAssetClass;
  engine: string;
  market: string;
  board: string;
  currency: string;
  price_kind: "rub" | "percent";
  face_value: string | null;
  risk_facts?: InstrumentRiskFacts | null;
}
export interface InstrumentRiskFacts {
  issuer_id?: string;
  issuer_name?: string;
  credit_rating?: string;
  rating_scale?: "ru_national";
  rating_agency?: string;
  rating_source_url?: string;
  rating_as_of?: string;
  subordinated?: boolean;
  maturity_date?: string;
  source_url?: string;
  as_of?: string;
}
export interface Quote {
  secid: string;
  priceRub: string | null;
  rawPrice: string | null;
  priceKind: "rub" | "percent";
  accruedInterestRub?: string | null;
  quoteTime: string | null;
  fetchedAt: string;
  source: "MOEX" | "synthetic_demo";
  stale: boolean;
  priceStatus: "last" | "market" | "previous_close" | "unavailable" | "demo";
}
export interface Profile {
  id: string;
  display_name: string;
  nickname: string;
  demo_plan: "base" | "plus";
  demo_seeded_at?: string | null;
}
export type Targets = Record<AssetClass, number>;
export interface Settings {
  goal_classes?: AssetClass[];
  theme: "light" | "dark" | "system";
  quote_refresh: "manual" | "60";
  allow_diary_context: boolean;
  mask_account_names: boolean;
  notification_rules: Record<string, boolean>;
  assistant_model?: AssistantModelId;
}
export interface DiaryEntry {
  id: string;
  user_id: string;
  operation_id: string | null;
  asset_operation_id?: string | null;
  secid: string | null;
  body: string;
  tags: string[];
  mood: string | null;
  created_at: string;
  updated_at: string;
}
export interface Conversation {
  id: string;
  user_id: string;
  title: string;
  created_at: string;
}
export interface Message {
  id: string;
  user_id: string;
  conversation_id: string;
  role: "user" | "assistant";
  content: string;
  status: string;
  client_request_id: string;
  created_at: string;
  model_id?: AssistantModelId | null;
}
export interface Notification {
  id: string;
  user_id: string;
  kind: string;
  subject_key: string;
  body: string;
  route: string;
  read_at: string | null;
  created_at: string;
}
export interface Risk {
  answers: number[];
  score: number;
  horizon: string;
  drawdown: string;
}
export interface AppData {
  profile: Profile;
  accounts: Account[];
  operations: Operation[];
  asset_operations: AssetOperation[];
  private_assets: PrivateAsset[];
  instruments: Instrument[];
  targets: Targets;
  settings: Settings;
  risk: Risk;
  diary_entries: DiaryEntry[];
  conversations: Conversation[];
  messages: Message[];
  notifications: Notification[];
}
export type AssetOperationType =
  | "DEPOSIT"
  | "WITHDRAWAL"
  | "BUY"
  | "SELL"
  | "INCOME"
  | "REDEMPTION"
  | "INITIAL_BALANCE"
  | "COFINANCING"
  | "PENSION_TRANSFER"
  | "INVESTMENT_RESULT";
export interface AssetOperation {
  id: string;
  user_id: string;
  account_id: string;
  type: AssetOperationType;
  private_asset_id: string | null;
  occurred_at: string;
  created_at: string;
  client_request_id: string;
  quantity: string | null;
  price_rub: string | null;
  amount_rub: string | null;
  fee_rub: string;
  note: string;
  mood: DecisionMood | null;
}
export interface PrivateAsset {
  id: string;
  user_id: string;
  account_id: string;
  title: string;
  identifier: string;
  issuer_name: string;
  maturity_date: string | null;
  valuation_price_rub: string | null;
  valuation_as_of: string | null;
  valuation_source: string;
  created_at: string;
}
export interface ReferenceQuote {
  code: string;
  priceRub: string;
  asOf: string;
  fetchedAt: string;
  source: "CBR" | "synthetic_demo";
  unit: "currency" | "gram";
  stale: boolean;
}
