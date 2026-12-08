import { goalClasses, validateGoalSelection } from "./lib/goal-settings";
import { profileDraft } from "./lib/profile";
import type { AssetClass, Targets } from "./types";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { User } from "@supabase/supabase-js";
import type {
  Account,
  AppData,
  DiaryEntry,
  Message,
  Operation,
  Quote,
  AssistantModelId,
  AssetOperation,
  PrivateAsset,
  ReferenceQuote,
} from "./types";
import { defaults, demoData, demoQuotes, emptyData, uid } from "./lib/demo";
import { decimal, ledger } from "./lib/finance";
import { supabase } from "./lib/supabase";
import { functionError } from "./lib/function-error";
import { normalizeCoverId } from "./lib/account-covers";
import { observeAuth, dataAccessError } from "./lib/auth-session";
import {
  DEFAULT_ASSISTANT_MODEL,
  isAssistantModel,
} from "./lib/assistant-models";
import { validMood } from "./lib/moods";
import { completeTargets } from "./lib/asset-classes";
import { assetLedger, combinedPortfolio } from "./lib/asset-finance";
import { isSecurityAccount } from "./lib/account-types";
import { demoReferenceQuotes } from "./lib/reference-quotes";

const PREVIEW_KEY = "arcwise-preview-v1";
function persistPreview(data: AppData) {
  try {
    localStorage.setItem(PREVIEW_KEY, JSON.stringify(data));
  } catch {
    throw new Error(
      "Не удалось сохранить изменения в браузере. Проверьте доступность хранилища и свободное место.",
    );
  }
}
function savedPreview(): AppData {
  try {
    const s = localStorage.getItem(PREVIEW_KEY);
    if (!s) return demoData();
    const saved: AppData = JSON.parse(s);
    return {
      ...saved,
      settings: {
        ...defaults,
        ...saved.settings,
        goal_classes: goalClasses(saved.settings.goal_classes),
      },
      asset_operations: saved.asset_operations ?? [],
      private_assets: saved.private_assets ?? [],
      targets: completeTargets(saved.targets),
      accounts: saved.accounts.map((a) => ({
        ...a,
        cover_id: normalizeCoverId(a.cover_id),
      })),
    };
  } catch {
    return demoData();
  }
}
function useAppState() {
  const [data, setData] = useState<AppData>(() =>
    !supabase && sessionStorage.getItem("arcwise-preview") === "true"
      ? savedPreview()
      : emptyData(),
  );
  const [user, setUser] = useState<User | null>(null);
  const [preview, setPreview] = useState(
    () => !supabase && sessionStorage.getItem("arcwise-preview") === "true",
  );
  const [ready, setReady] = useState(!supabase);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [quotes, setQuotes] = useState<Record<string, Quote>>(() =>
    !supabase && sessionStorage.getItem("arcwise-preview") === "true"
      ? demoQuotes()
      : {},
  );
  const [refreshing, setRefreshing] = useState(false);
  const [referenceQuotes, setReferenceQuotes] = useState<
    Record<string, ReferenceQuote>
  >(() =>
    !supabase && sessionStorage.getItem("arcwise-preview") === "true"
      ? demoReferenceQuotes()
      : {},
  );
  const [quoteError, setQuoteError] = useState("");
  const currentOwner = useRef<string | null>(null);
  const generation = useRef(0);
  const [theme, setThemeState] = useState<AppData["settings"]["theme"]>(
    () =>
      (localStorage.getItem("arcwise-theme") as AppData["settings"]["theme"]) ||
      "light",
  );
  const applyTheme = (value: AppData["settings"]["theme"]) => {
    setThemeState(value);
    localStorage.setItem("arcwise-theme", value);
  };
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      document.documentElement.dataset.theme =
        theme === "system" ? (media.matches ? "dark" : "light") : theme;
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 4000);
    return () => clearTimeout(t);
  }, [toast]);
  async function load(owner: string, token: number) {
    if (!supabase) return;
    const bootstrap = await supabase.rpc("bootstrap_demo_user");
    if (bootstrap.error) throw dataAccessError(bootstrap.error);
    const names = [
      "profiles",
      "accounts",
      "operations",
      "instruments",
      "targets",
      "settings",
      "risk_profiles",
      "diary_entries",
      "conversations",
      "messages",
      "notifications",
      "private_assets",
      "asset_operations",
      "reference_cache",
    ] as const;
    const rows = await Promise.all(
      names.map(async (name) => {
        const accumulated: Record<string, unknown>[] = [];
        for (let start = 0; start <= 10000; start += 1000) {
          const table =
            name === "asset_operations"
              ? "asset_operations_client"
              : name === "private_assets"
                ? "private_assets_client"
                : name === "accounts"
                  ? "accounts_client"
                  : name;
          let query = supabase!
            .from(table)
            .select("*")
            .order(
              name === "instruments" || name === "reference_cache"
                ? name === "instruments"
                  ? "secid"
                  : "code"
                : ["targets", "settings", "risk_profiles"].includes(name)
                  ? "user_id"
                  : "id",
            )
            .range(start, start + 999);
          if (name !== "instruments" && name !== "reference_cache")
            query = query.eq(name === "profiles" ? "id" : "user_id", owner);
          const result = await query;
          if (result.error) return result;
          accumulated.push(...(result.data ?? []));
          if (accumulated.length > 10000)
            throw new Error(
              "Слишком большой набор данных: требуется отдельная загрузка страниц.",
            );
          if ((result.data?.length ?? 0) < 1000)
            return { data: accumulated, error: null };
        }
        return { data: accumulated, error: null };
      }),
    );
    rows.forEach((r) => {
      if (r.error) throw dataAccessError(r.error);
    });
    if (token !== generation.current) return;
    const [
      profiles,
      accounts,
      operations,
      instruments,
      targets,
      settings,
      risk,
      diary,
      conversations,
      messages,
      notifications,
      privateAssets,
      assetOperations,
      referenceCache,
    ] = rows.map((r) => r.data ?? []);
    const base = emptyData(owner);
    if (
      profiles.length !== 1 ||
      profiles[0].id !== owner ||
      targets.length !== 1 ||
      settings.length !== 1 ||
      risk.length !== 1
    )
      throw new Error(
        "Supabase не вернул профиль или настройки пользователя. Проверьте bootstrap_demo_user и RLS; локальные данные не будут подставлены.",
      );
    const target = targets[0];
    if (!("assistant_model" in settings[0]))
      throw new Error(
        "Требуется обновление базы Arcwise. Примените добавочную миграцию 202611300001_usability.sql; существующие данные сохранятся.",
      );
    setData({
      ...base,
      profile: profiles[0] ?? base.profile,
      accounts: accounts.map((a) => ({
        ...a,
        cover_id: normalizeCoverId(a.cover_id),
      })),
      operations,
      private_assets: privateAssets,
      asset_operations: assetOperations,
      instruments,
      targets: target ? completeTargets(target) : base.targets,
      settings: {
        ...defaults,
        ...settings[0],
        goal_classes: goalClasses(settings[0]?.goal_classes),
      },
      risk: risk[0] ?? base.risk,
      diary_entries: diary,
      conversations,
      messages,
      notifications,
    } as unknown as AppData);
    setReferenceQuotes(
      Object.fromEntries(
        referenceCache.map((row) => [
          String(row.code),
          row.quote as unknown as ReferenceQuote,
        ]),
      ),
    );
    if (settings[0])
      applyTheme(settings[0].theme as AppData["settings"]["theme"]);
  }
  async function reload() {
    if (!user || !supabase) return;
    const epoch = generation.current;
    setError("");
    try {
      await load(user.id, epoch);
    } catch (e) {
      if (epoch === generation.current) setError(message(e));
    }
  }
  useEffect(() => {
    if (!supabase) return;
    let disposed = false;
    const apply = async (next: User | null) => {
      if (disposed) return;
      if (currentOwner.current === next?.id) return;
      currentOwner.current = next?.id ?? null;
      const token = ++generation.current;
      setReady(false);
      setError("");
      setQuotes({});
      setReferenceQuotes({});
      setUser(next);
      setData(emptyData(next?.id));
      try {
        if (next) await load(next.id, token);
      } catch (e) {
        if (token === generation.current) setError(message(e));
      } finally {
        if (!disposed && token === generation.current) setReady(true);
      }
    };
    const stop = observeAuth(supabase.auth, apply, (e) => {
      if (!disposed) {
        setError(message(e));
        setReady(true);
      }
    });
    return () => {
      disposed = true;
      stop();
      generation.current++;
      currentOwner.current = null;
    };
    // A session change owns the complete load; previews are only available without a Supabase configuration.
  }, []);
  useEffect(() => {
    if (preview)
      try {
        localStorage.setItem(PREVIEW_KEY, JSON.stringify(data));
      } catch {
        setError(
          "Не удалось сохранить данные в браузере. Проверьте доступность хранилища.",
        );
      }
  }, [data, preview]);
  async function refreshQuotes() {
    if (preview) {
      setQuoteError(
        "MOEX и ЦБ РФ не подключены в локальном просмотре. Показаны демонстрационные цены.",
      );
      return;
    }
    if (!supabase || !user) return;
    const owner = generation.current;
    setRefreshing(true);
    setQuoteError("");
    try {
      const { data: result, error } = await supabase.functions.invoke(
        "market-data",
        {
          body: {
            secids: data.instruments.map((i) => i.secid),
            currencies: [
              ...new Set(
                data.accounts
                  .filter((a) => a.account_type === "currency")
                  .map((a) => a.currency ?? "USD"),
              ),
            ],
            metals: [
              ...new Set(
                data.accounts
                  .filter((a) => a.account_type === "metal")
                  .map((a) => a.metal_code ?? "XAU"),
              ),
            ],
          },
        },
      );
      if (error) throw await functionError(error);
      if (result.error) throw new Error(result.error);
      if (owner !== generation.current) return;
      setQuotes(
        Object.fromEntries((result.quotes as Quote[]).map((q) => [q.secid, q])),
      );
      if (result.referenceQuotes)
        setReferenceQuotes(
          Object.fromEntries(
            (result.referenceQuotes as ReferenceQuote[]).map((q) => [
              q.code,
              q,
            ]),
          ),
        );
      if (result.errors?.length) setQuoteError(result.errors.join(" · "));
    } catch (e) {
      if (owner === generation.current) {
        setQuoteError(message(e));
        setQuotes((q) =>
          Object.fromEntries(
            Object.entries(q).map(([k, v]) => [k, { ...v, stale: true }]),
          ),
        );
      }
    } finally {
      if (owner === generation.current) setRefreshing(false);
    }
  }
  useEffect(() => {
    if (!user || !ready || error) return;
    if (document.visibilityState === "visible") void refreshQuotes();
    const interval = setInterval(() => {
      if (
        document.visibilityState === "visible" &&
        data.settings.quote_refresh === "60"
      )
        void refreshQuotes();
    }, 60000);
    return () => clearInterval(interval);
  }, [user?.id, ready, data.settings.quote_refresh, error]);
  async function write(
    table: string,
    row: Record<string, unknown>,
    onConflict?: string,
  ) {
    if (!supabase || preview) return;
    const epoch = generation.current;
    const result = onConflict
      ? await supabase.from(table).upsert(row, { onConflict })
      : await supabase.from(table).upsert(row);
    if (result.error) throw result.error;
    ensureCurrent(epoch);
  }
  function ensureCurrent(epoch: number) {
    if (generation.current !== epoch)
      throw new Error(
        "Сессия изменилась. Откройте данные текущего пользователя.",
      );
  }
  async function remove(table: string, id: string) {
    const epoch = generation.current;
    if (supabase && !preview) {
      const { error } = await supabase.from(table).delete().eq("id", id);
      if (error) throw error;
    }
    ensureCurrent(epoch);
  }
  const owner = () => user?.id ?? "preview";
  async function saveAccount(
    input: Partial<Account> & {
      name: string;
      broker_label: string;
      account_type: Account["account_type"];
    },
  ) {
    const existing = data.accounts.find((a) => a.id === input.id);
    const hasHistory =
      existing &&
      ([...data.operations, ...data.asset_operations].some(
        (o) => o.account_id === existing.id,
      ) ||
        data.private_assets.some((a) => a.account_id === existing.id));
    if (
      hasHistory &&
      (input.account_type !== existing.account_type ||
        (input.currency ?? existing.currency ?? "RUB") !==
          (existing.currency ?? "RUB") ||
        (input.metal_code ?? existing.metal_code ?? null) !==
          (existing.metal_code ?? null))
    )
      throw new Error(
        "Тип счёта, валюту и металл нельзя менять после появления операций. Создайте отдельный счёт.",
      );
    if (!input.name.trim() || !input.broker_label.trim())
      throw new Error("Заполните название счёта и брокера");
    const unitsChanged =
      existing &&
      (input.account_type !== existing.account_type ||
        (input.currency ?? existing.currency) !== existing.currency ||
        (input.metal_code ?? null) !== (existing.metal_code ?? null));
    if (unitsChanged)
      input = {
        ...input,
        valuation_price_rub: null,
        valuation_as_of: null,
        valuation_source: "",
      };
    if (
      input.account_type === "currency" &&
      input.currency === "RUB" &&
      input.valuation_price_rub != null
    )
      throw new Error("Рублёвый остаток оценивается по курсу 1 ₽");
    validateValuation(input);
    const account: Account = {
      id: input.id ?? uid(),
      created_at: existing?.created_at ?? new Date().toISOString(),
      is_demo: existing?.is_demo ?? false,
      currency: existing?.currency ?? "RUB",
      metal_code: existing?.metal_code ?? null,
      ...input,
      user_id: owner(),
      name: input.name.trim(),
      broker_label: input.broker_label.trim(),
      cover_id: normalizeCoverId(input.cover_id ?? existing?.cover_id),
    };
    try {
      await write("accounts", account as unknown as Record<string, unknown>);
    } catch (e) {
      if (
        e &&
        typeof e === "object" &&
        "code" in e &&
        ["42703", "PGRST204"].includes(String(e.code))
      )
        throw new Error(
          "В базе не добавлено поле обложки. Примените миграцию 202611290001_account_covers.sql, затем повторите сохранение.",
        );
      throw e;
    }
    setData((d) => ({
      ...d,
      accounts: [...d.accounts.filter((a) => a.id !== account.id), account],
    }));
    setToast("Счёт сохранён");
  }
  async function savePrivateAsset(input: PrivateAsset) {
    const epoch = generation.current;
    const account = data.accounts.find((a) => a.id === input.account_id);
    if (account?.account_type !== "smart")
      throw new Error("Выпуск ЦФА доступен только на смарт-счёте");
    if (!input.title.trim() || !input.issuer_name.trim())
      throw new Error("Заполните название выпуска и эмитента");
    validateValuation(input);
    let saved = { ...input, user_id: owner() };
    if (supabase && !preview) {
      const { data: result, error } = await supabase.rpc("save_private_asset", {
        p_asset: saved,
      });
      if (error) throw error;
      saved = result;
    }
    ensureCurrent(epoch);
    setData((d) => ({
      ...d,
      private_assets: [
        ...d.private_assets.filter((a) => a.id !== saved.id),
        saved,
      ],
    }));
    setToast("Выпуск ЦФА сохранён");
  }
  async function deletePrivateAsset(id: string) {
    if (data.asset_operations.some((o) => o.private_asset_id === id))
      throw new Error("У выпуска есть операции. Сначала удалите их в журнале.");
    const epoch = generation.current;
    if (supabase && !preview) {
      const { error } = await supabase.rpc("delete_private_asset", {
        p_asset_id: id,
      });
      if (error) throw error;
    }
    ensureCurrent(epoch);
    setData((d) => ({
      ...d,
      private_assets: d.private_assets.filter((a) => a.id !== id),
    }));
  }
  async function saveAssetOperation(op: AssetOperation, edit = false) {
    const epoch = generation.current;
    if (!validMood(op.mood)) throw new Error("Выберите настроение из списка");
    const account = data.accounts.find((a) => a.id === op.account_id);
    if (!account || isSecurityAccount(account))
      throw new Error("Выберите соответствующий счёт");
    const previous = data.asset_operations.find(
      (o) => o.client_request_id === op.client_request_id,
    );
    let saved = !edit && previous ? previous : { ...op, user_id: owner() };
    assetLedger(
      account,
      [...data.asset_operations.filter((o) => o.id !== saved.id), saved],
      data.private_assets,
    );
    if (supabase && !preview) {
      const { data: result, error } = await supabase.rpc(
        "save_asset_operation",
        { p_operation: saved, p_operation_id: edit ? saved.id : null },
      );
      if (error) throw error;
      saved = result;
    }
    ensureCurrent(epoch);
    setData((d) => {
      const old = d.diary_entries.find(
          (n) => n.asset_operation_id === saved.id,
        ),
        time = new Date().toISOString();
      return {
        ...d,
        asset_operations: [
          ...d.asset_operations.filter((o) => o.id !== saved.id),
          saved,
        ],
        diary_entries: [
          ...d.diary_entries.filter((n) => n.asset_operation_id !== saved.id),
          ...(saved.note || saved.mood
            ? [
                {
                  id: old?.id ?? uid(),
                  user_id: owner(),
                  operation_id: null,
                  asset_operation_id: saved.id,
                  secid: null,
                  body: saved.note || "Операция по счёту · " + account.name,
                  tags: ["заметка к сделке"],
                  mood: saved.mood,
                  created_at: old?.created_at ?? time,
                  updated_at: time,
                },
              ]
            : []),
        ],
      };
    });
    if (supabase && !preview) await reload();
    setToast("Операция сохранена");
  }
  async function deleteAssetOperation(id: string) {
    const epoch = generation.current,
      op = data.asset_operations.find((o) => o.id === id),
      account = data.accounts.find((a) => a.id === op?.account_id);
    if (!account) throw new Error("Операция не найдена");
    assetLedger(
      account,
      data.asset_operations.filter((o) => o.id !== id),
      data.private_assets,
    );
    if (supabase && !preview) {
      const { error } = await supabase.rpc("delete_asset_operation", {
        p_operation_id: id,
      });
      if (error) throw error;
    }
    ensureCurrent(epoch);
    setData((d) => ({
      ...d,
      asset_operations: d.asset_operations.filter((o) => o.id !== id),
      diary_entries: d.diary_entries.filter((n) => n.asset_operation_id !== id),
    }));
    setToast("Операция удалена");
  }
  async function deleteAccount(id: string) {
    const epoch = generation.current;
    if (supabase && !preview) {
      const { error } = await supabase.rpc("delete_account", {
        p_account_id: id,
      });
      if (error) throw error;
    }
    ensureCurrent(epoch);
    const opIds = [...data.operations, ...data.asset_operations]
      .filter((o) => o.account_id === id)
      .map((o) => o.id);
    setData((d) => ({
      ...d,
      accounts: d.accounts.filter((a) => a.id !== id),
      operations: d.operations.filter((o) => o.account_id !== id),
      asset_operations: d.asset_operations.filter((o) => o.account_id !== id),
      private_assets: d.private_assets.filter((a) => a.account_id !== id),
      diary_entries: d.diary_entries.filter(
        (n) => !opIds.includes(n.operation_id ?? n.asset_operation_id ?? ""),
      ),
    }));
    setToast("Счёт и связанные операции удалены");
  }
  async function saveOperation(op: Operation, edit = false) {
    if (!validMood(op.mood)) throw new Error("Выберите настроение из списка");
    const epoch = generation.current;
    if (
      !data.accounts.some((a) => a.id === op.account_id && isSecurityAccount(a))
    )
      throw new Error("Сначала создайте счёт");
    const previous = data.operations.find(
      (o) => o.client_request_id === op.client_request_id,
    );
    const next = [
      ...data.operations.filter(
        (o) => o.id !== op.id && o.client_request_id !== op.client_request_id,
      ),
      !edit && previous ? previous : op,
    ];
    ledger(next);
    let saved = op;
    if (supabase && !preview) {
      const { data: result, error } = await supabase.rpc(
        edit ? "update_operation" : "create_operation",
        edit ? { p_operation_id: op.id, p_operation: op } : { p_operation: op },
      );
      if (error) throw error;
      saved = result;
      if (!saved?.id)
        throw new Error(
          "Сервер не вернул сохранённую операцию. Обновите журнал и повторите.",
        );
    }
    ensureCurrent(epoch);
    const time = new Date().toISOString();
    setData((d) => {
      const old = d.diary_entries.find((n) => n.operation_id === saved.id);
      return {
        ...d,
        operations: [...d.operations.filter((o) => o.id !== saved.id), saved],
        diary_entries: [
          ...d.diary_entries.filter((n) => n.operation_id !== saved.id),
          ...(saved.note || saved.mood
            ? [
                {
                  id: old?.id ?? uid(),
                  user_id: owner(),
                  operation_id: saved.id,
                  secid: saved.secid,
                  body:
                    saved.note ||
                    `${saved.type} · ${saved.secid ?? "Денежная операция"}`,
                  tags: ["заметка к сделке"],
                  mood: saved.mood ?? null,
                  created_at: old?.created_at ?? time,
                  updated_at: time,
                },
              ]
            : []),
        ],
      };
    });
    if (supabase && !preview) await reload();
    setToast("Операция сохранена");
  }
  async function deleteOperation(id: string) {
    if (data.asset_operations.some((o) => o.id === id))
      return deleteAssetOperation(id);
    const epoch = generation.current;
    ledger(data.operations.filter((o) => o.id !== id));
    if (supabase && !preview) {
      const { error } = await supabase.rpc("delete_operation", {
        p_operation_id: id,
      });
      if (error) throw error;
    }
    ensureCurrent(epoch);
    setData((d) => ({
      ...d,
      operations: d.operations.filter((o) => o.id !== id),
      diary_entries: d.diary_entries.filter((n) => n.operation_id !== id),
    }));
    setToast("Операция удалена");
  }
  async function saveDiary(
    input: Partial<DiaryEntry> & {
      body: string;
      tags: string[];
      mood: string | null;
    },
  ) {
    const now = new Date().toISOString();
    const existing = data.diary_entries.find((n) => n.id === input.id);
    const entry: DiaryEntry = {
      id: uid(),
      user_id: owner(),
      operation_id: null,
      secid: null,
      created_at: now,
      ...existing,
      ...input,
      updated_at: now,
    };
    await write("diary_entries", entry as unknown as Record<string, unknown>);
    setData((d) => ({
      ...d,
      diary_entries: [
        entry,
        ...d.diary_entries.filter((n) => n.id !== entry.id),
      ],
    }));
    setToast("Запись сохранена");
  }
  async function deleteDiary(id: string) {
    await remove("diary_entries", id);
    setData((d) => ({
      ...d,
      diary_entries: d.diary_entries.filter((n) => n.id !== id),
    }));
  }
  async function saveGoalPreferences(selected: AssetClass[], targets: Targets) {
    validateGoalSelection(selected, targets);
    const epoch = generation.current;
    if (supabase && !preview) {
      const { error } = await supabase.rpc("save_goal_preferences", {
        p_classes: selected,
        p_targets: targets,
      });
      if (error) throw dataAccessError(error);
    }
    ensureCurrent(epoch);
    if (preview)
      persistPreview({
        ...data,
        settings: { ...data.settings, goal_classes: selected },
        targets,
      });
    setData((d) => ({
      ...d,
      settings: { ...d.settings, goal_classes: selected },
      targets,
    }));
    setToast("Классы и цели сохранены");
  }
  async function saveSection<
    K extends "profile" | "settings" | "targets" | "risk",
  >(section: K, value: AppData[K]) {
    if (
      section === "settings" &&
      (value as AppData["settings"]).assistant_model !== undefined &&
      !isAssistantModel((value as AppData["settings"]).assistant_model)
    )
      throw new Error("Неизвестная модель ассистента");
    if (
      section === "profile" &&
      ((value as AppData["profile"]).display_name !==
        data.profile.display_name ||
        (value as AppData["profile"]).nickname !== data.profile.nickname)
    )
      profileDraft(
        (value as AppData["profile"]).display_name,
        (value as AppData["profile"]).nickname,
      );
    const table = {
      profile: "profiles",
      settings: "settings",
      targets: "targets",
      risk: "risk_profiles",
    }[section];
    const row =
      section === "profile"
        ? {
            id: owner(),
            display_name: (value as AppData["profile"]).display_name,
            nickname: (value as AppData["profile"]).nickname,
            demo_plan: (value as AppData["profile"]).demo_plan,
          }
        : { ...value, user_id: owner() };
    if (section === "profile" && supabase && !preview) {
      // PostgREST upsert also updates the conflict key; profiles deliberately
      // grant UPDATE only on editable columns, never id or the seed marker.
      const epoch = generation.current;
      const { id, ...editable } = row as {
        id: string;
        display_name: string;
        nickname: string;
        demo_plan: string;
      };
      const result = await supabase
        .from("profiles")
        .update(editable)
        .eq("id", id)
        .select("id")
        .single();
      if (result.error) throw dataAccessError(result.error);
      ensureCurrent(epoch);
    } else {
      const writable = { ...row } as Record<string, unknown>;
      if (section === "settings") delete writable.goal_classes;
      await write(table, writable, "user_id");
    }
    if (preview) persistPreview({ ...data, [section]: value });
    setData((d) => ({ ...d, [section]: value }));
    if (section === "settings")
      applyTheme((value as AppData["settings"]).theme);
    setToast("Изменения сохранены");
  }
  async function newConversation(title = "Новый диалог") {
    const c = {
      id: uid(),
      user_id: owner(),
      title: title.slice(0, 90),
      created_at: new Date().toISOString(),
    };
    await write("conversations", c);
    setData((d) => ({ ...d, conversations: [c, ...d.conversations] }));
    return c.id;
  }
  async function ask(
    conversationId: string,
    text: string,
    requestId: string,
    selectedSecid?: string,
    includeDiary = false,
    local = false,
    signal?: AbortSignal,
    model: AssistantModelId = DEFAULT_ASSISTANT_MODEL,
  ) {
    if (!isAssistantModel(model))
      throw new Error("Неизвестная модель ассистента");
    const epoch = generation.current;
    if (!local) {
      if (!supabase || preview)
        throw new Error(
          "AI ещё не подключён. Можно отдельно запросить локальный демоответ.",
        );
      const { data: result, error } = await supabase.functions.invoke(
        "assistant",
        {
          body: {
            conversationId,
            text,
            client_request_id: requestId,
            selectedSecid,
            includeDiary,
            model,
          },
          signal,
        },
      );
      if (error) throw await functionError(error);
      if (result.error) throw new Error(result.error);
      ensureCurrent(epoch);
      await reload();
      return;
    }
    const p = combinedPortfolio(
      data.operations,
      data.instruments,
      quotes,
      data.accounts,
      data.asset_operations,
      data.private_assets,
      referenceQuotes,
    );
    const content = `Локальный демоответ · DeepSeek не вызывался\n\nОценённая стоимость портфеля: ${p.total.toFixed(2)} ₽${p.partial ? " (частичная оценка)" : ""}. Денежный остаток: ${p.cash.toFixed(2)} ₽. Открытых позиций: ${p.positionCount}.\n\nСопоставьте текущую структуру с целями. План ребалансировки рассчитывается приложением на странице «Цели». Истории новостей и календаря будущих выплат здесь нет.${includeDiary ? "\n\nДля анализа личных записей подключите серверный AI. Локальный ответ не создаёт ссылки на источники." : ""}\n\nНе является индивидуальной инвестиционной рекомендацией.`;
    const now = new Date().toISOString();
    const messages: Message[] = [
      {
        id: uid(),
        user_id: owner(),
        conversation_id: conversationId,
        role: "user",
        content: text,
        status: "local_demo",
        model_id: null,
        client_request_id: requestId,
        created_at: now,
      },
      {
        id: uid(),
        user_id: owner(),
        conversation_id: conversationId,
        role: "assistant",
        content,
        status: "local_demo",
        model_id: null,
        client_request_id: requestId,
        created_at: now,
      },
    ];
    for (const m of messages)
      await write("messages", m as unknown as Record<string, unknown>);
    setData((d) => ({
      ...d,
      messages: [
        ...d.messages.filter((m) => m.client_request_id !== requestId),
        ...messages,
      ],
    }));
  }
  async function readNotifications() {
    const epoch = generation.current;
    const now = new Date().toISOString();
    if (supabase && !preview) {
      const { error } = await supabase
        .from("notifications")
        .update({ read_at: now })
        .is("read_at", null);
      if (error) throw error;
    }
    ensureCurrent(epoch);
    setData((d) => ({
      ...d,
      notifications: d.notifications.map((n) => ({ ...n, read_at: now })),
    }));
  }
  useEffect(() => {
    if (!ready || (!preview && !user) || !Object.keys(quotes).length) return;
    const p = combinedPortfolio(
      data.operations,
      data.instruments,
      quotes,
      data.accounts,
      data.asset_operations,
      data.private_assets,
      referenceQuotes,
    );
    const now = new Date().toISOString();
    const candidates: {
      kind: string;
      subject_key: string;
      body: string;
      route: string;
    }[] = [];
    if (
      !p.partial &&
      p.total.gt(0) &&
      data.settings.notification_rules.deviation
    ) {
      const off = Object.entries(p.classes).filter(([k, v]) =>
        v
          .div(p.total)
          .times(100)
          .minus(data.targets[k as keyof typeof data.targets])
          .abs()
          .gt(5),
      );
      if (off.length)
        candidates.push({
          kind: "Структура отклонилась от цели",
          subject_key: `deviation:${now.slice(0, 10)}`,
          body: `Порог 5 п.п. превышен по ${off.length} классам. Откройте план, чтобы сравнить факт и цель.`,
          route: "/goals",
        });
    }
    if (data.settings.notification_rules.drawdown)
      for (const pos of p.positions) {
        if (pos.percent && pos.percent.lt(-10))
          candidates.push({
            kind: `${pos.secid}: просадка ${pos.percent.toFixed(1)} %`,
            subject_key: `drawdown:${pos.secid}:${now.slice(0, 10)}`,
            body: "Цена ниже средней более чем на 10 %. Посмотрите текущую позицию и свои заметки.",
            route: `/securities/${pos.secid}`,
          });
      }
    const added = candidates
      .filter(
        (n) => !data.notifications.some((x) => x.subject_key === n.subject_key),
      )
      .map((n) => ({
        ...n,
        id: uid(),
        user_id: owner(),
        read_at: null,
        created_at: now,
      }));
    if (!added.length) return;
    let cancelled = false;
    void (async () => {
      try {
        if (supabase && !preview) {
          const { error } = await supabase.from("notifications").upsert(added, {
            onConflict: "user_id,subject_key",
            ignoreDuplicates: true,
          });
          if (error) throw error;
        }
        if (!cancelled)
          setData((d) => ({
            ...d,
            notifications: [
              ...added.filter(
                (n) =>
                  !d.notifications.some((x) => x.subject_key === n.subject_key),
              ),
              ...d.notifications,
            ],
          }));
      } catch (e) {
        if (!cancelled) setToast("Уведомления не сохранены: " + message(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    quotes,
    data.operations,
    data.asset_operations,
    data.accounts,
    data.private_assets,
    referenceQuotes,
    data.targets,
    data.settings.notification_rules,
    ready,
    preview,
    user?.id,
  ]);
  async function logout() {
    generation.current++;
    if (supabase) {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    }
    setPreview(false);
    sessionStorage.removeItem("arcwise-preview");
    setUser(null);
    setData(emptyData());
    setQuotes({});
    setReferenceQuotes({});
  }
  function enterPreview() {
    generation.current++;
    const saved = savedPreview();
    setData(saved);
    setQuotes(demoQuotes());
    setReferenceQuotes(demoReferenceQuotes());
    setPreview(true);
    sessionStorage.setItem("arcwise-preview", "true");
  }
  return {
    data,
    user,
    preview,
    ready,
    error,
    toast,
    quotes,
    referenceQuotes,
    refreshing,
    quoteError,
    theme,
    setToast,
    setError,
    reload,
    applyTheme,
    enterPreview,
    logout,
    refreshQuotes,
    saveAccount,
    deleteAccount,
    savePrivateAsset,
    deletePrivateAsset,
    saveAssetOperation,
    saveOperation,
    deleteOperation,
    saveDiary,
    deleteDiary,
    saveSection,
    saveGoalPreferences,
    newConversation,
    ask,
    readNotifications,
  };
}
export const message = (e: unknown) =>
  e instanceof Error
    ? e.message
    : typeof e === "object" && e && "message" in e
      ? String(e.message)
      : "Не удалось выполнить запрос. Повторите попытку.";
type AppState = ReturnType<typeof useAppState>;
const Context = createContext<AppState | null>(null);
export function AppProvider({ children }: { children: ReactNode }) {
  const state = useAppState();
  return <Context.Provider value={state}>{children}</Context.Provider>;
}
export function useApp() {
  const c = useContext(Context);
  if (!c) throw new Error("AppProvider отсутствует");
  return c;
}

function validateValuation(input: {
  valuation_price_rub?: string | null;
  valuation_as_of?: string | null;
  valuation_source?: string;
}) {
  if (
    input.valuation_price_rub != null &&
    (!input.valuation_as_of ||
      !input.valuation_source?.trim() ||
      !/^\d{4}-\d{2}-\d{2}$/.test(input.valuation_as_of) ||
      !new Date(input.valuation_as_of).getTime() ||
      decimal(input.valuation_price_rub).lt(0) ||
      decimal(input.valuation_price_rub).gt("1000000000000000"))
  )
    throw new Error(
      "Для ручной оценки укажите неотрицательную цену за единицу, дату и источник",
    );
}
