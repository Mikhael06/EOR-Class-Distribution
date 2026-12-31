/* EOR GTD Distribution — Interactive Desktop Frontend */

const state = {
  workspace: "season", // "season" | "preseason" | "awards"
  activeClass: "GT3", // "GT3" | "LMP2" | "GTP"
  classCounts: { GT3: 0, LMP2: 0, GTP: 0 },
  seasons: [],
  activeSeason: "Season 1",
  sessions: [],
  preseasonSessions: [],
  presets: {},
  evaluation: null,
  sessionEvaluations: {},
  preseasonEvaluation: null,
  preseasonSessionEvaluations: {},
  seasonScope: "all", // "all" | "<session_id>"
  psScope: "all", // "all" | "<session_id>"
  prMode: "season", // mode currently shown in Power Ranking Studio
  roster: [],
  config: null,
  preseasonConfig: null,
  rosterFilter: "all",
  rosterSearch: "",
  leagueRosterFilter: "all",
  leagueRosterSearch: "",
  psFilter: "all",
  psSearch: "",
  psSortField: "rank",
  psSortAsc: true,
  sortField: "rank",
  sortAsc: true,
  awardsClass: "GTP",
  awardsMinRaces: 1,
  awardsRespectInactive: true,
  awardsData: null,
  awardsTab: "matrix", // "matrix" | "p1" | "clincher" | "surgeon" | "infiltrator" | "mr_consistent"
  awardsSearch: "",
  awardsFilter: "all", // "all" | "eligible"
  awardsSortField: "wins",
  awardsSortAsc: false,
  awardsOverrideSessionId: null,
  awardsOverrideEntries: [],
  awardsOverrideDragKey: null,
  importPreview: null,
  activeDriverKey: null,
  activeSessionId: null,
  draggingGoalpost: false,
  draggingPsGoalpost: false,
  promptCallback: null,
};

function isGt3Class() {
  return state.activeClass === "GT3";
}

function activeClassAccent() {
  if (state.activeClass === "LMP2") return "#3b82f6";
  if (state.activeClass === "GTP") return "#f97316";
  return "#10b981";
}

let previewTimer = null;
let psPreviewTimer = null;
let toastTimer = null;

// ── Helpers ──────────────────────────────────────────────────────────────────

function api() {
  return window.pywebview && window.pywebview.api;
}

function $(id) {
  return document.getElementById(id);
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatLapTime(sec) {
  if (sec === null || sec === undefined || Number.isNaN(Number(sec)) || Number(sec) <= 0) {
    return "--";
  }
  const s = Number(sec);
  const mins = Math.floor(s / 60);
  const rem = s - mins * 60;
  if (mins > 0) {
    return `${mins}:${rem.toFixed(3).padStart(6, "0")}`;
  }
  return `${rem.toFixed(3)}s`;
}

function showToast(msg, type = "info") {
  const el = $("toast");
  el.textContent = msg;
  el.className = `toast ${type === "error" ? "toast-error" : type === "success" ? "toast-success" : ""}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), 3400);
}

function openModal(id) {
  $(id).classList.remove("hidden");
}

function closeModal(id) {
  $(id).classList.add("hidden");
}

// ── Bootstrap & State Application ────────────────────────────────────────────

let appInitialized = false;

async function initApp() {
  if (appInitialized) return;
  appInitialized = true;
  bindEvents();
  try {
    const data = await api().get_state(null, state.activeClass);
    applyFullState(data);
  } catch (err) {
    showToast(`Failed to initialize: ${err}`, "error");
  }
}

function applyFullState(data) {
  const prevSeason = state.activeSeason;
  const prevClass = state.activeClass;
  state.seasons = data.seasons || [];
  state.activeSeason = data.active_season;
  if (data.active_class) state.activeClass = data.active_class;
  if (data.class_counts) state.classCounts = data.class_counts;
  state.sessions = data.sessions || [];
  state.preseasonSessions = data.preseason_sessions || [];
  state.presets = data.presets || {};
  state.evaluation = data.evaluation;
  state.sessionEvaluations = data.session_evaluations || {};
  state.preseasonEvaluation = data.preseason_evaluation;
  state.preseasonSessionEvaluations = data.preseason_session_evaluations || {};
  state.roster = data.roster || [];
  state.config = { ...data.evaluation.config };
  if (data.preseason_evaluation && data.preseason_evaluation.config) {
    state.preseasonConfig = { ...data.preseason_evaluation.config };
  }

  // Reset scope to "all" if switching seasons/classes or if selected session was deleted
  if (
    prevSeason !== state.activeSeason ||
    prevClass !== state.activeClass ||
    (state.seasonScope !== "all" && !state.sessionEvaluations[state.seasonScope])
  ) {
    state.seasonScope = "all";
  }
  if (prevSeason !== state.activeSeason || (state.psScope !== "all" && !state.preseasonSessionEvaluations[state.psScope])) {
    state.psScope = "all";
  }

  syncClassChrome();
  renderSeasonSelect();
  renderScopeSelectors();
  renderPresets();
  syncControlsFromConfig(state.config);
  renderEvaluation(getActiveSeasonEval());
  renderLeagueRosterTab();
  renderSessionsTab();

  if (state.preseasonConfig) {
    syncPreseasonControls(state.preseasonConfig);
  }
  if (state.preseasonEvaluation) {
    renderPreseasonEvaluation(getActivePreseasonEval());
  }
  renderPreseasonSessionsTab();

  if (state.workspace === "awards") {
    refreshAwards();
  }

  if (data.import_message) {
    showToast(data.import_message, "success");
  }
}

function syncClassChrome() {
  const gt3 = isGt3Class();
  const cls = state.activeClass;
  const counts = state.classCounts || {};

  if ($("pillClassGT3")) $("pillClassGT3").textContent = String(counts.GT3 ?? 0);
  if ($("pillClassLMP2")) $("pillClassLMP2").textContent = String(counts.LMP2 ?? 0);
  if ($("pillClassGTP")) $("pillClassGTP").textContent = String(counts.GTP ?? 0);

  const activeView =
    state.workspace === "awards"
      ? "awards"
      : state.workspace === "preseason"
        ? "preseason"
        : cls;
  document.querySelectorAll("#workspaceModeSwitch .mode-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === activeView);
  });

  document.body.classList.toggle("rack-stack-mode", !gt3 && state.workspace === "season");
  $("benchmarkPanel").classList.toggle("hidden", !gt3);
  $("kpiCard5").classList.toggle("hidden", !gt3);
  $("distChartLegend").classList.toggle("hidden", !gt3);

  $("brandSubtitle").textContent =
    state.workspace === "awards"
      ? "Elbows Out Racing · Post-Season Awards"
      : state.workspace === "preseason"
        ? "Elbows Out Racing · Pre-Season Testing Ballpark"
        : gt3
          ? "Elbows Out Racing · Benchmark & Power Rankings"
          : `Elbows Out Racing · ${cls} Rack & Stack Power Rankings`;

  $("distChartTitle").textContent = gt3
    ? "Driver Score Distribution & Benchmark Score"
    : `${cls} Score Distribution (Rack & Stack)`;
  $("distChartHint").textContent = gt3
    ? "Drag the amber benchmark handle to test manual cutoffs · Click any driver node to inspect"
    : `Pure ${cls} rack-and-stack power distribution · Click any driver node to inspect`;
  $("trendChartTitle").textContent = gt3 ? "Benchmark Trend" : `${cls} Field Mean Trend`;
  $("trendChartHint").textContent = gt3
    ? "Benchmark vs. Field Mean by Round"
    : "Average Field Score by Round";

  $("tabBtnPlacement").textContent = gt3 ? "Driver Placement" : `${cls} Rack & Stack`;
  $("tabBtnLeagueRoster").innerHTML = `${gt3 ? "League Roster" : `${cls} Roster`} <span class="tab-pill" id="leagueRosterCountPill">${(state.roster || []).length}</span>`;
  $("thDeltaCol").textContent = gt3 ? "Δ Benchmark" : "Gap to #1";

  if (!gt3) {
    state.rosterFilter = "all";
    state.leagueRosterFilter = "all";
  }
}

function getActiveSeasonEval() {
  if (state.seasonScope !== "all" && state.sessionEvaluations[state.seasonScope]) {
    return state.sessionEvaluations[state.seasonScope];
  }
  return state.evaluation;
}

function getActivePreseasonEval() {
  if (state.psScope !== "all" && state.preseasonSessionEvaluations[state.psScope]) {
    return state.preseasonSessionEvaluations[state.psScope];
  }
  return state.preseasonEvaluation;
}

function sessionTrackLabel(s) {
  if (!s) return "Session";
  return (s.track_name || "").trim() || (s.event_name || "").trim() || `Round ${s.round_number || ""}`.trim();
}

function renderScopeSelectors() {
  const sSel = $("seasonScopeSelect");
  const sOpts = [
    `<option value="all">Full Season (All Included Rounds)</option>`,
    ...state.sessions
      .filter((s) => state.sessionEvaluations[String(s.id)])
      .map(
        (s) =>
          `<option value="${s.id}">Round ${s.round_number} — ${escapeHtml(sessionTrackLabel(s))}${s.included ? "" : " (Excluded)"}</option>`
      ),
  ];
  sSel.innerHTML = sOpts.join("");
  sSel.value = state.seasonScope;

  if (state.seasonScope === "all") {
    const inc = state.sessions.filter((s) => s.included).length;
    $("seasonScopeMeta").textContent = inc ? `${inc} included round(s)` : "";
  } else {
    const ev = state.sessionEvaluations[state.seasonScope];
    const sm = ev && ev.session_meta;
    $("seasonScopeMeta").textContent = sm
      ? [sm.event_date, "Single-Race Power Ranking"].filter(Boolean).join(" · ")
      : "";
  }

  const pSel = $("psScopeSelect");
  const pOpts = [
    `<option value="all">All Pre-Season Testing Sessions</option>`,
    ...state.preseasonSessions
      .filter((s) => state.preseasonSessionEvaluations[String(s.id)])
      .map(
        (s) =>
          `<option value="${s.id}">Test ${s.round_number} — ${escapeHtml(sessionTrackLabel(s))}${s.included ? "" : " (Excluded)"}</option>`
      ),
  ];
  pSel.innerHTML = pOpts.join("");
  pSel.value = state.psScope;

  if (state.psScope === "all") {
    const inc = state.preseasonSessions.filter((s) => s.included).length;
    $("psScopeMeta").textContent = inc ? `${inc} included test(s)` : "";
  } else {
    const ev = state.preseasonSessionEvaluations[state.psScope];
    const sm = ev && ev.session_meta;
    $("psScopeMeta").textContent = sm
      ? [sm.event_date, "Single-Test Power Ranking"].filter(Boolean).join(" · ")
      : "";
  }
}

function renderSeasonSelect() {
  const sel = $("seasonSelect");
  sel.innerHTML = state.seasons
    .map(
      (s) =>
        `<option value="${escapeHtml(s)}" ${s === state.activeSeason ? "selected" : ""}>${escapeHtml(s)}</option>`
    )
    .join("");
}

function renderPresets() {
  const sel = $("presetSelect");
  const current = sel.value;
  sel.innerHTML =
    `<option value="">Load weight preset…</option>` +
    Object.keys(state.presets)
      .map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`)
      .join("");
  if (current && state.presets[current]) sel.value = current;
}

function syncControlsFromConfig(cfg) {
  // Main weights
  $("weight_qualifying").value = cfg.weight_qualifying;
  $("weight_finishing").value = cfg.weight_finishing;
  $("weight_racecraft").value = cfg.weight_racecraft;
  $("weight_irating").value = cfg.weight_irating ?? 10;
  updateWeightVisuals(cfg);

  // Sub-weights & thresholds
  $("subweight_race_pace").value = cfg.subweight_race_pace;
  const pacePct = Number(cfg.subweight_race_pace);
  $("valFinSplit").textContent = `${pacePct}% / ${100 - pacePct}%`;

  $("subweight_incidents").value = cfg.subweight_incidents;
  $("valSwInc").textContent = cfg.subweight_incidents;
  $("subweight_pos_delta").value = cfg.subweight_pos_delta;
  $("valSwDelta").textContent = cfg.subweight_pos_delta;
  $("subweight_completion").value = cfg.subweight_completion;
  $("valSwComp").textContent = cfg.subweight_completion;

  $("quali_pace_ceiling_pct").value = cfg.quali_pace_ceiling_pct;
  $("race_pace_ceiling_pct").value = cfg.race_pace_ceiling_pct;
  $("max_incidents_per_lap").value = cfg.max_incidents_per_lap;
  $("pace_reference_mode").value = cfg.pace_reference_mode;
  $("missing_quali_mode").value = cfg.missing_quali_mode;

  // iRating normalization controls
  const irMode = cfg.irating_mode || "fixed_range";
  $("irating_mode").value = irMode;
  $("irating_floor").value = cfg.irating_floor ?? 1000;
  $("irating_ceiling").value = cfg.irating_ceiling ?? 4500;
  $("ctrlIratingRange").classList.toggle("hidden", irMode !== "fixed_range");

  // Goalpost controls
  document.querySelectorAll("#goalpostModeButtons .seg-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.mode === cfg.goalpost_mode);
  });
  $("gpCtrlPercentile").classList.toggle("hidden", cfg.goalpost_mode !== "percentile");
  $("gpCtrlStddev").classList.toggle("hidden", cfg.goalpost_mode !== "stddev");
  $("gpCtrlManual").classList.toggle("hidden", cfg.goalpost_mode !== "manual");
  $("gpCtrlGap").classList.toggle("hidden", cfg.goalpost_mode !== "natural_gap");

  $("pro_percentile_pct").value = cfg.pro_percentile_pct;
  $("valProPct").textContent = `${Number(cfg.pro_percentile_pct).toFixed(0)}%`;

  $("stddev_offset").value = cfg.stddev_offset;
  const sd = Number(cfg.stddev_offset);
  $("valStdOffset").textContent = `${sd >= 0 ? "+" : ""}${sd.toFixed(2)}σ`;

  $("manual_cutoff").value = cfg.manual_cutoff;
  $("valManualCutoff").textContent = Number(cfg.manual_cutoff).toFixed(1);

  $("bubble_margin").value = cfg.bubble_margin;
  $("valBubbleMargin").textContent = `±${Number(cfg.bubble_margin).toFixed(1)}`;

  // History controls
  $("history_mode").value = cfg.history_mode;
  $("ctrlRollingWindow").classList.toggle("hidden", cfg.history_mode !== "rolling");
  $("ctrlRecencyDecay").classList.toggle("hidden", cfg.history_mode !== "recency_weighted");

  $("rolling_window").value = cfg.rolling_window;
  $("valRolling").textContent = cfg.rolling_window;

  $("recency_decay").value = cfg.recency_decay;
  $("valDecay").textContent = Number(cfg.recency_decay).toFixed(2);

  $("drop_worst_races").value = String(cfg.drop_worst_races);
  $("min_races_for_goalpost").value = cfg.min_races_for_goalpost;
}

function updateWeightVisuals(cfg) {
  const wq = Number(cfg.weight_qualifying);
  const wf = Number(cfg.weight_finishing);
  const wr = Number(cfg.weight_racecraft);
  const wi = Number(cfg.weight_irating ?? 0);
  const total = Math.max(wq + wf + wr + wi, 0.0001);
  const pq = (wq / total) * 100;
  const pf = (wf / total) * 100;
  const pr = (wr / total) * 100;
  const pi = (wi / total) * 100;

  $("valWQuali").textContent = wq.toFixed(0);
  $("pctWQuali").textContent = `(${pq.toFixed(0)}%)`;
  $("valWFinish").textContent = wf.toFixed(0);
  $("pctWFinish").textContent = `(${pf.toFixed(0)}%)`;
  $("valWRacecraft").textContent = wr.toFixed(0);
  $("pctWRacecraft").textContent = `(${pr.toFixed(0)}%)`;
  $("valWIrating").textContent = wi.toFixed(0);
  $("pctWIrating").textContent = `(${pi.toFixed(0)}%)`;

  $("wbQuali").style.width = `${pq}%`;
  $("wbFinish").style.width = `${pf}%`;
  $("wbRacecraft").style.width = `${pr}%`;
  $("wbIrating").style.width = `${pi}%`;

  const irOn = wi > 0;
  if (irOn) {
    try { localStorage.setItem("eor_last_irating_weight", String(Math.round(wi))); } catch (_) {}
  }
  const irToggle = $("toggleIncludeIrating");
  if (irToggle) {
    irToggle.checked = irOn;
    $("irToggleState").textContent = irOn ? "ON" : "OFF";
    $("irToggleWrap").classList.toggle("is-on", irOn);
  }
  const irSliderGrp = $("iratingSliderGroup");
  if (irSliderGrp) irSliderGrp.classList.toggle("is-muted", !irOn);
}

function readConfigFromControls() {
  const pacePct = Number($("subweight_race_pace").value);
  return {
    ...state.config,
    weight_qualifying: Number($("weight_qualifying").value),
    weight_finishing: Number($("weight_finishing").value),
    weight_racecraft: Number($("weight_racecraft").value),
    weight_irating: Number($("weight_irating").value),
    subweight_race_pace: pacePct,
    subweight_finish_pos: 100 - pacePct,
    subweight_incidents: Number($("subweight_incidents").value),
    subweight_pos_delta: Number($("subweight_pos_delta").value),
    subweight_completion: Number($("subweight_completion").value),
    quali_pace_ceiling_pct: Number($("quali_pace_ceiling_pct").value) || 4.0,
    race_pace_ceiling_pct: Number($("race_pace_ceiling_pct").value) || 4.5,
    max_incidents_per_lap: Number($("max_incidents_per_lap").value) || 0.5,
    pace_reference_mode: $("pace_reference_mode").value,
    missing_quali_mode: $("missing_quali_mode").value,
    irating_mode: $("irating_mode").value,
    irating_floor: Number($("irating_floor").value) || 0,
    irating_ceiling: Number($("irating_ceiling").value) || 4500,
    pro_percentile_pct: Number($("pro_percentile_pct").value),
    stddev_offset: Number($("stddev_offset").value),
    manual_cutoff: Number($("manual_cutoff").value),
    bubble_margin: Number($("bubble_margin").value),
    history_mode: $("history_mode").value,
    rolling_window: Number($("rolling_window").value),
    recency_decay: Number($("recency_decay").value),
    drop_worst_races: Number($("drop_worst_races").value),
    min_races_for_goalpost: Math.max(1, Number($("min_races_for_goalpost").value) || 1),
  };
}

function scheduleConfigPreview() {
  state.config = readConfigFromControls();
  syncControlsFromConfig(state.config);
  clearTimeout(previewTimer);
  previewTimer = setTimeout(async () => {
    try {
      const res = await api().preview_config(state.activeSeason, state.config, state.activeClass);
      state.evaluation = res.evaluation;
      if (res.session_evaluations) state.sessionEvaluations = res.session_evaluations;
      if (res.roster) state.roster = res.roster;
      renderEvaluation(getActiveSeasonEval());
      renderLeagueRosterTab();
    } catch (err) {
      console.error(err);
    }
  }, 35);
}

async function commitConfigSave() {
  clearTimeout(previewTimer);
  state.config = readConfigFromControls();
  syncControlsFromConfig(state.config);
  try {
    const res = await api().save_config(state.activeSeason, state.config, state.activeClass);
    state.evaluation = res.evaluation;
    if (res.session_evaluations) state.sessionEvaluations = res.session_evaluations;
    if (res.roster) state.roster = res.roster;
    renderEvaluation(getActiveSeasonEval());
    renderLeagueRosterTab();
  } catch (err) {
    showToast(`Error saving settings: ${err}`, "error");
  }
}

// ── Render Evaluation (KPIs, Charts, Roster) ─────────────────────────────────

function renderEvaluation(ev) {
  if (!ev) return;
  const gp = ev.goalpost;
  const sum = ev.summary;
  const gt3 = isGt3Class();
  const drivers = ev.drivers || [];

  $("badgeCutoffLive").textContent = `${gp.cutoff.toFixed(1)} pts`;
  $("goalpostExplanation").textContent = gp.explanation;

  if (gt3) {
    $("kpiCard1").className = "kpi-card kpi-amber";
    $("kpiCard2").className = "kpi-card kpi-pro";
    $("kpiCard3").className = "kpi-card kpi-gtd";
    $("kpiLabel1").textContent = "Benchmark Score";
    $("kpiCutoff").textContent = sum.total_drivers ? `${gp.cutoff.toFixed(2)}` : "--";
    $("kpiCutoffSub").textContent = sum.total_drivers
      ? `Mean ${gp.mean.toFixed(1)} · Med ${gp.median.toFixed(1)} · σ ${gp.stdev.toFixed(1)}`
      : "No drivers scored";

    const curProCount = drivers.filter((d) => d.current_league_class === "GTD Pro").length;
    const curGtdCount = drivers.filter((d) => d.current_league_class === "GTD").length;

    $("kpiLabel2").textContent = "GTD Pro";
    $("kpiProCount").textContent = `${curProCount}/${sum.pro_count}`;
    const proPct = sum.total_drivers ? ((sum.pro_count / sum.total_drivers) * 100).toFixed(0) : 0;
    $("kpiProPct").textContent = `Current / Suggested (${proPct}% of ${sum.total_drivers})`;

    $("kpiLabel3").textContent = "GTD";
    $("kpiGtdCount").textContent = `${curGtdCount}/${sum.gtd_count}`;
    const gtdPct = sum.total_drivers ? ((sum.gtd_count / sum.total_drivers) * 100).toFixed(0) : 0;
    $("kpiGtdPct").textContent = `Current / Suggested (${gtdPct}% of ${sum.total_drivers})`;

    $("kpiLabel4").textContent = "On the Bubble";
    $("kpiBubbleCount").textContent = String(sum.bubble_count);
    $("kpiBubbleSub").textContent = `Within ±${Number(ev.config.bubble_margin).toFixed(1)} pts`;

    $("kpiLabel5").textContent = "Season Movement";
    $("kpiMovement").textContent = `▲ ${sum.promoted_count} / ▼ ${sum.relegated_count}`;
    $("kpiMovementSub").textContent = sum.prev_season_name
      ? `vs ${sum.prev_season_name}`
      : "No prior season";
  } else {
    const leader = drivers[0] || null;
    $("kpiCard1").className = "kpi-card kpi-amber";
    $("kpiCard2").className = "kpi-card kpi-neutral";
    $("kpiCard3").className = "kpi-card kpi-neutral";
    $("kpiLabel1").textContent = `${state.activeClass} Leader`;
    $("kpiCutoff").textContent = leader ? `${leader.final_score.toFixed(2)}` : "--";
    $("kpiCutoffSub").textContent = leader ? leader.driver_name : `No ${state.activeClass} races yet`;

    $("kpiLabel2").textContent = "Field Average";
    $("kpiProCount").textContent = sum.total_drivers ? gp.mean.toFixed(1) : "--";
    $("kpiProPct").textContent = sum.total_drivers
      ? `Med ${gp.median.toFixed(1)} · σ ${gp.stdev.toFixed(1)}`
      : "No drivers scored";

    $("kpiLabel3").textContent = `${state.activeClass} Drivers`;
    $("kpiGtdCount").textContent = String(sum.total_drivers);
    $("kpiGtdPct").textContent = "Active rack & stack";

    $("kpiLabel4").textContent = "Race Rounds";
    $("kpiBubbleCount").textContent = String(sum.sessions_included);
    $("kpiBubbleSub").textContent = `${state.activeClass} included rounds`;
  }
  $("sessionCountPill").textContent = String(state.sessions.length);

  const inactBtn = $("btnInactiveIndicator");
  if (sum.inactive_count > 0) {
    inactBtn.textContent = `${sum.inactive_count} inactive excluded`;
    inactBtn.classList.remove("hidden");
  } else {
    inactBtn.classList.add("hidden");
  }

  renderDistributionChart(ev);
  renderTrendChart(state.evaluation || ev);
  renderRosterTable(ev);
}

// ── Interactive SVG Distribution & Moving Goalpost Chart ─────────────────────

function renderDistributionChart(ev) {
  const svg = $("distChartSvg");
  const wrap = $("distChartWrap");
  const width = Math.max(wrap.clientWidth || 640, 320);
  const height = Math.max(wrap.clientHeight || 225, 180);
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);

  const drivers = ev.drivers || [];
  if (!drivers.length) {
    svg.innerHTML = `
      <text x="${width / 2}" y="${height / 2}" text-anchor="middle" fill="#647692" font-size="13">
        Import iRacing results or click "Load Demo Season" to visualize the Benchmark Score
      </text>`;
    return;
  }

  const gp = ev.goalpost;
  const cutoff = gp.cutoff;
  const bubble = Number(ev.config.bubble_margin) || 0;

  const scores = drivers.map((d) => d.final_score);
  const rawMin = Math.min(...scores, cutoff - bubble);
  const rawMax = Math.max(...scores, cutoff + bubble);
  const pad = Math.max((rawMax - rawMin) * 0.12, 4);
  const xMin = Math.max(50, Math.floor(rawMin - pad));
  const xMax = Math.min(100, Math.ceil(rawMax + pad));
  const xSpan = Math.max(xMax - xMin, 5);

  const ml = 38;
  const mr = 24;
  const mt = 32;
  const mb = 30;
  const plotW = width - ml - mr;
  const plotH = height - mt - mb;

  const xOf = (score) => ml + ((score - xMin) / xSpan) * plotW;
  const scoreOfX = (px) => Math.max(50, Math.min(100, xMin + ((px - ml) / plotW) * xSpan));

  const cutX = xOf(cutoff);
  const bLeftX = xOf(Math.max(xMin, cutoff - bubble));
  const bRightX = xOf(Math.min(xMax, cutoff + bubble));
  const meanX = xOf(gp.mean);

  // Stack / beeswarm y-positions so nearby drivers never overlap
  const sortedByScore = [...drivers].sort((a, b) => a.final_score - b.final_score);
  const placed = [];
  const radius = drivers.length > 35 ? 6 : 7.5;
  const minDist = radius * 2.35;
  const centerY = mt + plotH * 0.54;

  for (const d of sortedByScore) {
    const cx = xOf(d.final_score);
    let bestY = centerY;
    // Try alternating vertical offsets outward from center
    for (let step = 0; step < 18; step++) {
      const sign = step % 2 === 0 ? 1 : -1;
      const tier = Math.ceil(step / 2);
      const candY = centerY + sign * tier * (radius * 2.15);
      if (candY < mt + radius + 4 || candY > mt + plotH - radius - 4) continue;
      const collides = placed.some(
        (p) => Math.hypot(p.x - cx, p.y - candY) < minDist
      );
      if (!collides) {
        bestY = candY;
        break;
      }
    }
    placed.push({ d, x: cx, y: bestY });
  }

  // Grid ticks
  const tickCount = 6;
  let gridHtml = "";
  for (let i = 0; i <= tickCount; i++) {
    const val = xMin + (xSpan * i) / tickCount;
    const gx = xOf(val);
    gridHtml += `
      <line x1="${gx.toFixed(1)}" y1="${mt}" x2="${gx.toFixed(1)}" y2="${mt + plotH}" stroke="#1f2b40" stroke-dasharray="3 3" />
      <text x="${gx.toFixed(1)}" y="${height - 10}" text-anchor="middle" fill="#647692" font-size="11" font-family="Consolas, monospace">${val.toFixed(0)}</text>`;
  }

  const gt3 = isGt3Class();
  const accent = activeClassAccent();
  const topScore = drivers.length ? drivers[0].final_score : 50;

  // Driver nodes
  const nodesHtml = placed
    .map(({ d, x, y }) => {
      const isPro = d.assigned_class === "GTD Pro";
      const fill = gt3 ? (isPro ? "#ef4444" : "#10b981") : accent;
      const stroke = gt3 && d.on_bubble ? "#fbbf24" : gt3 && d.is_locked ? "#a5b4fc" : "#0b0f17";
      const strokeW = gt3 && (d.on_bubble || d.is_locked) ? 2.4 : 1.5;
      const initials = d.driver_name
        .split(/\s+/)
        .map((w) => w[0] || "")
        .join("")
        .slice(0, 2)
        .toUpperCase();
      return `
        <g class="drv-node" data-driver-key="${escapeHtml(d.driver_key)}" style="cursor: pointer;">
          <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${radius}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeW}" />
          ${
            radius >= 7
              ? `<text x="${x.toFixed(1)}" y="${(y + 3).toFixed(1)}" text-anchor="middle" fill="#fff" font-size="7.5" font-weight="700" pointer-events="none">${escapeHtml(initials)}</text>`
              : ""
          }
        </g>`;
    })
    .join("");

  svg.innerHTML = `
    ${
      gt3
        ? `
      <!-- Zone backgrounds -->
      <rect x="${ml}" y="${mt}" width="${Math.max(0, cutX - ml).toFixed(1)}" height="${plotH}" fill="rgba(16, 185, 129, 0.07)" />
      <rect x="${cutX.toFixed(1)}" y="${mt}" width="${Math.max(0, ml + plotW - cutX).toFixed(1)}" height="${plotH}" fill="rgba(239, 68, 68, 0.08)" />
      ${
        bubble > 0
          ? `<rect x="${bLeftX.toFixed(1)}" y="${mt}" width="${Math.max(0, bRightX - bLeftX).toFixed(1)}" height="${plotH}" fill="rgba(245, 158, 11, 0.13)" />`
          : ""
      }
      <!-- Zone labels -->
      <text x="${ml + 8}" y="${mt + 15}" fill="#34d399" font-size="10.5" font-weight="700" opacity="0.85">◀ GTD</text>
      <text x="${ml + plotW - 8}" y="${mt + 15}" text-anchor="end" fill="#f87171" font-size="10.5" font-weight="700" opacity="0.85">GTD PRO ▶</text>`
        : `
      <rect x="${ml}" y="${mt}" width="${plotW}" height="${plotH}" fill="rgba(59, 130, 246, 0.04)" />
      <text x="${ml + plotW - 8}" y="${mt + 15}" text-anchor="end" fill="${accent}" font-size="10.5" font-weight="700" opacity="0.9">${state.activeClass} RACK &amp; STACK ▶</text>`
    }

    <!-- Grid -->
    ${gridHtml}
    <line x1="${ml}" y1="${mt + plotH}" x2="${ml + plotW}" y2="${mt + plotH}" stroke="#324461" />

    <!-- Mean reference line -->
    <line x1="${meanX.toFixed(1)}" y1="${mt}" x2="${meanX.toFixed(1)}" y2="${mt + plotH}" stroke="#94a3b8" stroke-width="1.2" stroke-dasharray="4 4" opacity="0.65" />
    <text x="${meanX.toFixed(1)}" y="${mt - 14}" text-anchor="middle" fill="#94a3b8" font-size="9.5">Mean ${gp.mean.toFixed(1)}</text>

    <!-- Driver Dots -->
    ${nodesHtml}

    ${
      gt3
        ? `<!-- Draggable Goalpost Line & Handle -->
    <g id="goalpostHandle" style="cursor: ew-resize;">
      <line x1="${cutX.toFixed(1)}" y1="${mt - 4}" x2="${cutX.toFixed(1)}" y2="${mt + plotH}" stroke="#f59e0b" stroke-width="2.5" />
      <rect x="${(cutX - 34).toFixed(1)}" y="4" width="68" height="20" rx="5" fill="#f59e0b" />
      <text x="${cutX.toFixed(1)}" y="17.5" text-anchor="middle" fill="#0b0f17" font-size="11" font-weight="800" font-family="Consolas, monospace">⇄ ${cutoff.toFixed(1)}</text>
    </g>`
        : ""
    }
  `;

  // Store scale converter for drag interaction
  svg._scoreOfX = scoreOfX;

  // Bind hover tooltips & click-to-inspect
  const tooltip = $("chartTooltip");
  const driverMap = new Map(drivers.map((d) => [d.driver_key, d]));

  svg.querySelectorAll(".drv-node").forEach((node) => {
    const key = node.dataset.driverKey;
    const d = driverMap.get(key);
    if (!d) return;

    node.addEventListener("mouseenter", (e) => {
      const gap = d.final_score - topScore;
      const rightLbl = gt3 ? d.assigned_class : state.activeClass;
      const rightClr = gt3 ? (d.assigned_class === "GTD Pro" ? "#f87171" : "#34d399") : accent;
      const deltaText = gt3
        ? `(${d.delta_to_cutoff >= 0 ? "+" : ""}${d.delta_to_cutoff.toFixed(2)} vs Benchmark)`
        : d.rank === 1
          ? "(Leader)"
          : `(${gap.toFixed(2)} to #1)`;
      tooltip.innerHTML = `
        <div style="display:flex;justify-content:space-between;gap:12px;margin-bottom:4px;">
          <strong>#${d.rank} ${escapeHtml(d.driver_name)}</strong>
          <span style="color:${rightClr};font-weight:700;">${rightLbl}</span>
        </div>
        <div style="font-family:Consolas,monospace;font-size:12px;margin-bottom:4px;">
          Total: <strong>${d.final_score.toFixed(2)}</strong> ${deltaText}
        </div>
        <div style="color:#93a4be;font-size:11px;">
          Q: ${d.quali_score !== null ? d.quali_score.toFixed(1) : "--"} · F: ${d.finishing_score.toFixed(1)} · RC: ${d.racecraft_score.toFixed(1)} · iR: ${d.irating_score !== null && d.irating_score !== undefined ? d.irating_score.toFixed(1) : "--"}
        </div>
        ${gt3 && d.on_bubble ? `<div style="color:#fbbf24;font-size:11px;margin-top:3px;">★ On the Bubble</div>` : ""}
        ${gt3 && d.is_locked ? `<div style="color:#c7d2fe;font-size:11px;margin-top:2px;">🔒 Locked by Steward</div>` : ""}
      `;
      tooltip.classList.remove("hidden");
      positionTooltip(e, wrap, tooltip);
    });

    node.addEventListener("mousemove", (e) => positionTooltip(e, wrap, tooltip));
    node.addEventListener("mouseleave", () => tooltip.classList.add("hidden"));
    node.addEventListener("click", () => openDriverInspector(key));
  });

  // Bind draggable goalpost handle
  const handle = $("goalpostHandle");
  if (handle) {
    handle.addEventListener("mousedown", (e) => {
      e.preventDefault();
      state.draggingGoalpost = true;
      state.config.goalpost_mode = "manual";
      syncControlsFromConfig(state.config);
    });
  }
}

function positionTooltip(e, wrap, tooltip) {
  const rect = wrap.getBoundingClientRect();
  let x = e.clientX - rect.left + 14;
  let y = e.clientY - rect.top - 12;
  if (x + 210 > rect.width) x = e.clientX - rect.left - 210;
  if (y + 100 > rect.height) y = rect.height - 104;
  tooltip.style.left = `${Math.max(8, x)}px`;
  tooltip.style.top = `${Math.max(8, y)}px`;
}

// ── Goalpost Trend Chart Across Rounds ───────────────────────────────────────

function renderTrendChart(ev) {
  const svg = $("trendChartSvg");
  const wrap = $("trendChartWrap");
  const width = Math.max(wrap.clientWidth || 280, 220);
  const height = Math.max(wrap.clientHeight || 225, 180);
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);

  const hist = ev.goalpost_history || [];
  if (!hist.length) {
    svg.innerHTML = `<text x="${width / 2}" y="${height / 2}" text-anchor="middle" fill="#647692" font-size="12">No rounds yet</text>`;
    return;
  }

  const ml = 34;
  const mr = 18;
  const mt = 24;
  const mb = 30;
  const plotW = width - ml - mr;
  const plotH = height - mt - mb;

  const gt3 = isGt3Class();
  const accent = activeClassAccent();
  const vals = gt3 ? hist.flatMap((h) => [h.cutoff, h.mean]) : hist.map((h) => h.mean);
  const yMin = Math.max(50, Math.floor(Math.min(...vals) - 4));
  const yMax = Math.min(100, Math.ceil(Math.max(...vals) + 4));
  const ySpan = Math.max(yMax - yMin, 8);

  const xOf = (idx) =>
    hist.length === 1 ? ml + plotW / 2 : ml + (idx / (hist.length - 1)) * plotW;
  const yOf = (v) => mt + plotH - ((v - yMin) / ySpan) * plotH;

  let gridHtml = "";
  for (let i = 0; i <= 4; i++) {
    const v = yMin + (ySpan * i) / 4;
    const gy = yOf(v);
    gridHtml += `
      <line x1="${ml}" y1="${gy.toFixed(1)}" x2="${ml + plotW}" y2="${gy.toFixed(1)}" stroke="#1f2b40" stroke-dasharray="3 3" />
      <text x="${ml - 6}" y="${(gy + 3.5).toFixed(1)}" text-anchor="end" fill="#647692" font-size="10" font-family="Consolas, monospace">${v.toFixed(0)}</text>`;
  }

  const gpPts = hist.map((h, i) => `${xOf(i).toFixed(1)},${yOf(h.cutoff).toFixed(1)}`).join(" ");
  const meanPts = hist.map((h, i) => `${xOf(i).toFixed(1)},${yOf(h.mean).toFixed(1)}`).join(" ");

  const dotsHtml = hist
    .map((h, i) => {
      const cx = xOf(i);
      const cyGp = yOf(h.cutoff);
      const cyMean = yOf(h.mean);
      if (!gt3) {
        return `
          <circle cx="${cx.toFixed(1)}" cy="${cyMean.toFixed(1)}" r="4.5" fill="${accent}" stroke="#0b0f17" stroke-width="1.5" />
          <text x="${cx.toFixed(1)}" y="${(cyMean - 9).toFixed(1)}" text-anchor="middle" fill="${accent}" font-size="10" font-weight="700" font-family="Consolas, monospace">${h.mean.toFixed(1)}</text>
          <text x="${cx.toFixed(1)}" y="${height - 10}" text-anchor="middle" fill="#93a4be" font-size="10.5">R${h.round_number}</text>`;
      }
      return `
        <circle cx="${cx.toFixed(1)}" cy="${cyMean.toFixed(1)}" r="3" fill="#94a3b8" />
        <circle cx="${cx.toFixed(1)}" cy="${cyGp.toFixed(1)}" r="4.5" fill="#f59e0b" stroke="#0b0f17" stroke-width="1.5" />
        <text x="${cx.toFixed(1)}" y="${(cyGp - 9).toFixed(1)}" text-anchor="middle" fill="#fbbf24" font-size="10" font-weight="700" font-family="Consolas, monospace">${h.cutoff.toFixed(1)}</text>
        <text x="${cx.toFixed(1)}" y="${height - 10}" text-anchor="middle" fill="#93a4be" font-size="10.5">R${h.round_number}</text>`;
    })
    .join("");

  svg.innerHTML = `
    ${gridHtml}
    ${hist.length > 1 ? `<polyline fill="none" stroke="${gt3 ? "#94a3b8" : accent}" stroke-width="${gt3 ? "1.6" : "2.4"}" ${gt3 ? 'stroke-dasharray="4 3"' : ""} points="${meanPts}" />` : ""}
    ${gt3 && hist.length > 1 ? `<polyline fill="none" stroke="#f59e0b" stroke-width="2.4" points="${gpPts}" />` : ""}
    ${dotsHtml}
    <g font-size="10" fill="#93a4be">
      ${
        gt3
          ? `<line x1="${ml}" y1="10" x2="${ml + 14}" y2="10" stroke="#f59e0b" stroke-width="2.4" />
             <text x="${ml + 18}" y="13">Benchmark</text>
             <line x1="${ml + 78}" y1="10" x2="${ml + 92}" y2="10" stroke="#94a3b8" stroke-width="1.6" stroke-dasharray="4 3" />
             <text x="${ml + 96}" y="13">Mean</text>`
          : `<line x1="${ml}" y1="10" x2="${ml + 14}" y2="10" stroke="${accent}" stroke-width="2.4" />
             <text x="${ml + 18}" y="13">${state.activeClass} Field Mean</text>`
      }
    </g>
  `;
}

// ── Driver Placement Roster Table ────────────────────────────────────────────

function renderRosterTable(ev) {
  const drivers = ev.drivers || [];
  const hasDrivers = drivers.length > 0;
  $("emptyState").classList.toggle("hidden", hasDrivers);
  $("rosterTableWrap").classList.toggle("hidden", !hasDrivers);
  if (!hasDrivers) return;

  const q = state.rosterSearch.trim().toLowerCase();
  let filtered = drivers.filter((d) => {
    if (state.rosterFilter === "pro" && d.assigned_class !== "GTD Pro") return false;
    if (state.rosterFilter === "gtd" && d.assigned_class !== "GTD") return false;
    if (state.rosterFilter === "bubble" && !d.on_bubble) return false;
    if (state.rosterFilter === "moved" && d.movement !== "promoted" && d.movement !== "relegated") return false;
    if (state.rosterFilter === "locked" && !d.is_locked) return false;
    if (q) {
      const hay = `${d.driver_name} ${d.car_name} ${d.cust_id || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  // Sort
  const sf = state.sortField;
  const dir = state.sortAsc ? 1 : -1;
  filtered.sort((a, b) => {
    const va = a[sf];
    const vb = b[sf];
    if (typeof va === "string" || typeof vb === "string") {
      return String(va || "zzz").localeCompare(String(vb || "zzz")) * dir;
    }
    const na = va === null || va === undefined ? -9999 : Number(va);
    const nb = vb === null || vb === undefined ? -9999 : Number(vb);
    return (na - nb) * dir;
  });

  const gt3 = isGt3Class();
  const accent = activeClassAccent();
  const topScore = drivers.length ? drivers[0].final_score : 50;

  const tbody = $("rosterTbody");
  tbody.innerHTML = filtered
    .map((d) => {
      const isPro = d.assigned_class === "GTD Pro";
      const badges = [];
      if (gt3 && d.movement === "promoted") {
        badges.push(
          `<span class="badge badge-up" title="${escapeHtml(d.movement_reason || "Promoted to GTD Pro vs prior season")}">▲ Promoted</span>`
        );
      }
      if (gt3 && d.movement === "relegated") {
        badges.push(
          `<span class="badge badge-down" title="${escapeHtml(d.movement_reason || "Relegated to GTD vs prior season")}">▼ Relegated</span>`
        );
      }
      if (gt3 && d.is_locked) badges.push(`<span class="badge badge-lock" title="Class manually locked by steward">🔒</span>`);
      if (gt3 && d.provisional) badges.push(`<span class="badge badge-prov" title="Below minimum races for goalpost">PROV</span>`);

      const deltaCls = gt3
        ? d.on_bubble ? "delta-bubble" : d.delta_to_cutoff >= 0 ? "delta-pos" : "delta-neg"
        : d.rank === 1 ? "delta-bubble" : "";
      const qDef = d.avg_quali_deficit_pct !== null ? `+${d.avg_quali_deficit_pct.toFixed(2)}%` : "No Q";
      const rDef = d.avg_race_pace_deficit_pct !== null ? `+${d.avg_race_pace_deficit_pct.toFixed(2)}%` : "";
      const barColor = gt3 ? (isPro ? "#ef4444" : "#10b981") : accent;
      const adjTag = d.steward_adjustment ? ` (${d.steward_adjustment > 0 ? "+" : ""}${d.steward_adjustment})` : "";
      const gapToLead = d.final_score - topScore;

      return `
        <tr class="${gt3 && d.on_bubble ? "row-bubble" : ""}" data-driver-key="${escapeHtml(d.driver_key)}">
          <td class="num" style="color:var(--text-muted);">${d.rank}</td>
          <td>
            <div class="driver-cell-name">
              <span>${escapeHtml(d.driver_name)}</span>
              ${badges.join("")}
            </div>
            <div class="driver-cell-sub">
              ${escapeHtml(d.car_name || state.activeClass)}${d.latest_irating ? ` · ${d.latest_irating} iR` : ""}${d.steward_notes ? ` · 📝 ${escapeHtml(d.steward_notes)}` : ""}
            </div>
          </td>
          <td class="gt3-only">
            ${
              d.current_league_class
                ? `<span class="class-badge ${d.current_league_class === "GTD Pro" ? "class-pro" : "class-gtd"}">${escapeHtml(d.current_league_class)}</span>${
                    d.placement_status === "promote"
                      ? `<div class="score-sub" style="color:#f87171;">▲ Suggested Pro</div>`
                      : d.placement_status === "relegate"
                        ? `<div class="score-sub" style="color:#fbbf24;">▼ Suggested GTD</div>`
                        : ""
                  }`
                : `<span class="class-badge class-unassigned">Unassigned</span>`
            }
          </td>
          <td class="gt3-only">
            <span class="class-badge ${isPro ? "class-pro" : "class-gtd"}">${d.assigned_class}</span>
          </td>
          <td class="num">
            <div class="score-cell">
              <span class="score-main">${d.final_score.toFixed(2)}${adjTag}</span>
              <div class="mini-bar"><span style="width:${Math.max(8, Math.min(100, ((d.final_score - 50) / 50) * 90 + 10)).toFixed(1)}%;background:${barColor};"></span></div>
            </div>
          </td>
          <td class="num ${deltaCls}">
            ${
              gt3
                ? `${d.delta_to_cutoff >= 0 ? "+" : ""}${d.delta_to_cutoff.toFixed(2)}${d.on_bubble ? `<div class="score-sub" style="color:#fbbf24;">BUBBLE</div>` : ""}`
                : d.rank === 1
                  ? `<strong style="color:#fbbf24;">LEADER</strong>`
                  : `${gapToLead.toFixed(2)}`
            }
          </td>
          <td class="num">
            <div>${d.quali_score !== null ? d.quali_score.toFixed(1) : "--"}</div>
            <div class="score-sub">${qDef}</div>
          </td>
          <td class="num">
            <div>${d.finishing_score.toFixed(1)}</div>
            <div class="score-sub">P${d.avg_finish_pos.toFixed(1)} ${rDef}</div>
          </td>
          <td class="num">
            <div>${d.racecraft_score.toFixed(1)}</div>
            <div class="score-sub">${d.avg_inc_per_lap.toFixed(2)} inc/L · ${d.total_pos_delta >= 0 ? "+" : ""}${d.total_pos_delta} pos</div>
          </td>
          <td class="num">
            <div>${d.irating_score !== null && d.irating_score !== undefined ? d.irating_score.toFixed(1) : "--"}</div>
            <div class="score-sub">${d.latest_irating ? `${d.latest_irating} iR` : "No iR"}</div>
          </td>
          <td class="num">
            <div>${d.races_count}</div>
            ${d.dropped_races ? `<div class="score-sub">-${d.dropped_races} drop</div>` : ""}
          </td>
          <td>
            <button class="btn btn-ghost btn-xs btn-inspect" data-driver-key="${escapeHtml(d.driver_key)}">Inspect</button>
          </td>
        </tr>`;
    })
    .join("");

  tbody.querySelectorAll(".btn-inspect").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      openDriverInspector(btn.dataset.driverKey);
    });
  });

  tbody.querySelectorAll("tr").forEach((row) => {
    row.addEventListener("dblclick", () => openDriverInspector(row.dataset.driverKey));
  });
}

// ── League Roster Tab (Manual League Placements) ─────────────────────────────

function renderLeagueRosterTab() {
  const roster = state.roster || [];
  const activeRoster = roster.filter((r) => r.active !== false);
  const inactiveRoster = roster.filter((r) => r.active === false);
  $("leagueRosterCountPill").textContent = String(roster.length);

  const proCnt = activeRoster.filter((r) => r.current_league_class === "GTD Pro").length;
  const gtdCnt = activeRoster.filter((r) => r.current_league_class === "GTD").length;
  const unCnt = activeRoster.filter((r) => !r.current_league_class).length;
  const misCnt = activeRoster.filter(
    (r) => r.placement_status === "promote" || r.placement_status === "relegate"
  ).length;

  $("lrCountPro").textContent = String(proCnt);
  $("lrCountGtd").textContent = String(gtdCnt);
  $("lrCountUnassigned").textContent = String(unCnt);
  $("lrCountMismatch").textContent = String(misCnt);
  $("lrCountInactive").textContent = String(inactiveRoster.length);

  const hasAny = roster.length > 0;
  $("leagueRosterEmpty").classList.toggle("hidden", hasAny);
  $("leagueRosterTableWrap").classList.toggle("hidden", !hasAny);
  if (!hasAny) return;

  const q = state.leagueRosterSearch.trim().toLowerCase();
  const filtered = roster.filter((r) => {
    const isActive = r.active !== false;
    if (state.leagueRosterFilter === "inactive") {
      if (isActive) return false;
    } else if (state.leagueRosterFilter !== "all") {
      if (!isActive) return false;
      if (state.leagueRosterFilter === "pro" && r.current_league_class !== "GTD Pro") return false;
      if (state.leagueRosterFilter === "gtd" && r.current_league_class !== "GTD") return false;
      if (state.leagueRosterFilter === "unassigned" && r.current_league_class) return false;
      if (
        state.leagueRosterFilter === "mismatch" &&
        r.placement_status !== "promote" &&
        r.placement_status !== "relegate"
      ) {
        return false;
      }
    }
    if (q) {
      const hay = `${r.driver_name} ${r.car_name} ${r.cust_id || ""} ${r.steward_notes || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const tbody = $("leagueRosterTbody");
  tbody.innerHTML = filtered
    .map((r) => {
      const isActive = r.active !== false;
      const cur = r.current_league_class || "";
      const gpBadge = !isActive
        ? `<span class="class-badge class-unassigned">Excluded</span>`
        : r.goalpost_class
          ? `<span class="class-badge ${r.goalpost_class === "GTD Pro" ? "class-pro" : "class-gtd"}">${r.goalpost_class}</span>`
          : `<span class="class-badge class-unassigned">No Season Score</span>`;

      let statusHtml = `<span class="status-pill status-muted">• Unassigned</span>`;
      if (!isActive || r.placement_status === "inactive") {
        statusHtml = `<span class="status-pill status-muted">⏸ Inactive (Excluded)</span>`;
      } else if (r.placement_status === "match") {
        statusHtml = `<span class="status-pill status-match">✓ Matches Benchmark</span>`;
      } else if (r.placement_status === "promote") {
        statusHtml = `<span class="status-pill status-promote">▲ Suggested Promotion</span>`;
      } else if (r.placement_status === "relegate") {
        statusHtml = `<span class="status-pill status-relegate">▼ Suggested Relegation</span>`;
      } else if (r.placement_status === "no_races") {
        statusHtml = `<span class="status-pill status-muted">No Season Races</span>`;
      }

      const scoreText =
        isActive && r.final_score !== null
          ? `<div><strong>${r.final_score.toFixed(2)}</strong></div><div class="score-sub">${r.delta_to_cutoff >= 0 ? "+" : ""}${r.delta_to_cutoff.toFixed(2)} vs BM</div>`
          : `<span style="color:var(--text-dim);">--</span>`;

      const rowCls = !isActive
        ? "row-inactive"
        : r.placement_status === "promote" || r.placement_status === "relegate"
          ? "row-bubble"
          : "";

      return `
        <tr class="${rowCls}" data-driver-key="${escapeHtml(r.driver_key)}">
          <td>
            <div class="driver-cell-name">
              <span>${escapeHtml(r.driver_name)}</span>
              ${!isActive ? `<span class="badge badge-prov">INACTIVE</span>` : ""}
              ${r.locked_class ? `<span class="badge badge-lock" title="Projected class manually locked by steward">🔒</span>` : ""}
            </div>
            <div class="driver-cell-sub">
              ${r.cust_id ? `#${escapeHtml(r.cust_id)}` : "Manual"}${r.car_name ? ` · ${escapeHtml(r.car_name)}` : ""}${r.latest_irating ? ` · ${r.latest_irating} iR` : ""}${r.steward_notes ? ` · 📝 ${escapeHtml(r.steward_notes)}` : ""}
            </div>
          </td>
          <td>
            <div class="active-picker" data-driver-key="${escapeHtml(r.driver_key)}">
              <button class="active-btn ${isActive ? "is-active" : ""}" data-active="true" title="Include in scoring & goalpost distribution">Active</button>
              <button class="active-btn ${!isActive ? "is-inactive" : ""}" data-active="false" title="Exclude from scoring & goalpost distribution">Inactive</button>
            </div>
          </td>
          <td class="gt3-only">
            <div class="placement-picker" data-driver-key="${escapeHtml(r.driver_key)}">
              <button class="place-btn ${cur === "" ? "active-unassigned" : ""}" data-cls="">Unassigned</button>
              <button class="place-btn ${cur === "GTD" ? "active-gtd" : ""}" data-cls="GTD">GTD</button>
              <button class="place-btn ${cur === "GTD Pro" ? "active-pro" : ""}" data-cls="GTD Pro">GTD Pro</button>
            </div>
          </td>
          <td class="gt3-only">${gpBadge}</td>
          <td class="gt3-only">${statusHtml}</td>
          <td class="num">${scoreText}</td>
          <td class="num">
            <div>${r.season_races}</div>
            ${r.total_races > r.season_races ? `<div class="score-sub">${r.total_races} total</div>` : ""}
          </td>
          <td style="white-space:nowrap;">
            ${
              isActive && r.final_score !== null
                ? `<button class="btn btn-ghost btn-xs btn-lr-inspect" data-driver-key="${escapeHtml(r.driver_key)}">Inspect</button>`
                : ""
            }
            ${
              r.total_races === 0
                ? `<button class="btn btn-danger btn-xs btn-lr-delete" data-driver-key="${escapeHtml(r.driver_key)}" title="Remove manually added driver">✕</button>`
                : ""
            }
          </td>
        </tr>`;
    })
    .join("");

  tbody.querySelectorAll(".active-picker .active-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const picker = btn.closest(".active-picker");
      const dkey = picker.dataset.driverKey;
      const nextActive = btn.dataset.active === "true";
      try {
        const data = await api().set_driver_active(
          state.activeSeason,
          dkey,
          nextActive,
          state.activeClass
        );
        applyFullState(data);
      } catch (err) {
        showToast(`Failed to update driver status: ${err}`, "error");
      }
    });
  });

  tbody.querySelectorAll(".placement-picker .place-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const picker = btn.closest(".placement-picker");
      const dkey = picker.dataset.driverKey;
      const newCls = btn.dataset.cls || null;
      try {
        const data = await api().set_driver_league_class(
          state.activeSeason,
          dkey,
          newCls,
          state.activeClass
        );
        applyFullState(data);
      } catch (err) {
        showToast(`Failed to update placement: ${err}`, "error");
      }
    });
  });

  tbody.querySelectorAll(".btn-lr-inspect").forEach((btn) => {
    btn.addEventListener("click", () => openDriverInspector(btn.dataset.driverKey));
  });

  tbody.querySelectorAll(".btn-lr-delete").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!confirm("Remove this driver from the League Roster?")) return;
      const data = await api().delete_roster_driver(
        state.activeSeason,
        btn.dataset.driverKey,
        state.activeClass
      );
      applyFullState(data);
      showToast("Driver removed from roster.");
    });
  });
}

// ── Sessions Tab ─────────────────────────────────────────────────────────────

function renderSessionsTab() {
  const list = $("sessionsList");
  if (!state.sessions.length) {
    list.innerHTML = `<div class="empty-state" style="padding:28px;"><p>No sessions imported in this season yet.</p></div>`;
    return;
  }

  const scoredMap = new Map(
    ((state.evaluation && state.evaluation.sessions_scored) || []).map((s) => [s.session_id, s])
  );

  list.innerHTML = state.sessions
    .map((s) => {
      const sc = scoredMap.get(s.id);
      return `
        <div class="session-card ${s.included ? "" : "excluded"}">
          <input type="checkbox" class="sess-toggle" data-id="${s.id}" ${s.included ? "checked" : ""} title="Include round in scoring" style="width:16px;height:16px;cursor:pointer;" />
          <div>
            <div class="session-title">
              <span class="badge badge-amber">R${s.round_number}</span>
              <span>${escapeHtml(s.event_name)}</span>
              <span class="badge badge-prov">${s.source_format.toUpperCase()}</span>
            </div>
            <div class="session-meta">
              <span>${escapeHtml(s.track_name || "Unknown Track")}</span>
              <span>${escapeHtml(s.event_date || "No date")}</span>
              <span><strong>${s.entry_count}</strong> drivers</span>
              ${sc && sc.quali_ref_time ? `<span>Pole Ref: <strong>${formatLapTime(sc.quali_ref_time)}</strong></span>` : ""}
              ${sc && sc.race_pace_ref_time ? `<span>Race Pace Ref: <strong>${formatLapTime(sc.race_pace_ref_time)}</strong></span>` : ""}
            </div>
          </div>
          <div class="session-actions">
            <button class="btn btn-secondary btn-xs btn-edit-sess" data-id="${s.id}">Edit Entries</button>
            <button class="btn btn-danger btn-xs btn-del-sess" data-id="${s.id}">Delete</button>
          </div>
        </div>`;
    })
    .join("");

  list.querySelectorAll(".sess-toggle").forEach((cb) => {
    cb.addEventListener("change", async () => {
      const data = await api().update_session(
        state.activeSeason,
        Number(cb.dataset.id),
        { included: cb.checked },
        state.activeClass
      );
      applyFullState(data);
    });
  });

  list.querySelectorAll(".btn-edit-sess").forEach((btn) => {
    btn.addEventListener("click", () => openSessionEditor(Number(btn.dataset.id)));
  });

  list.querySelectorAll(".btn-del-sess").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!confirm("Delete this race session and all its entries?")) return;
      const data = await api().delete_session(
        state.activeSeason,
        Number(btn.dataset.id),
        state.activeClass
      );
      applyFullState(data);
      showToast("Session deleted.");
    });
  });
}

// ── Class & Workspace Switcher (GT3 / LMP2 / GTP / Pre-Season / Awards) ──────

async function switchView(view) {
  if (view === "awards") {
    state.workspace = "awards";
    $("seasonWorkspace").classList.add("hidden");
    $("preseasonWorkspace").classList.add("hidden");
    $("awardsWorkspace").classList.remove("hidden");
    $("btnImportLabel").textContent = "+ Upload Season JSONs";
    $("btnLoadSample").textContent = "Load Demo Season";

    // Auto-select a class with uploaded races if current awardsClass has 0 rounds
    const counts = state.classCounts || {};
    const curBase = state.awardsClass === "GTD Pro" || state.awardsClass === "GTD" ? "GT3" : state.awardsClass;
    if ((counts[curBase] || 0) === 0) {
      if ((counts.GTP || 0) > 0) state.awardsClass = "GTP";
      else if ((counts.LMP2 || 0) > 0) state.awardsClass = "LMP2";
      else if ((counts.GT3 || 0) > 0) state.awardsClass = "GT3";
    }

    syncClassChrome();
    await refreshAwards();
    return;
  }

  if (view === "preseason") {
    state.workspace = "preseason";
    $("seasonWorkspace").classList.add("hidden");
    $("awardsWorkspace").classList.add("hidden");
    $("preseasonWorkspace").classList.remove("hidden");
    $("btnImportLabel").textContent = "+ Import Testing Session";
    $("btnLoadSample").textContent = "Load Sample Test";
    syncClassChrome();
    requestAnimationFrame(() => {
      if (state.preseasonEvaluation) {
        renderPreseasonDistributionChart(getActivePreseasonEval());
        renderPreseasonTrendChart(state.preseasonEvaluation);
      }
    });
    return;
  }

  const nextClass = view === "LMP2" || view === "GTP" ? view : "GT3";
  const classChanged = nextClass !== state.activeClass;
  state.workspace = "season";
  state.activeClass = nextClass;
  $("seasonWorkspace").classList.remove("hidden");
  $("preseasonWorkspace").classList.add("hidden");
  $("awardsWorkspace").classList.add("hidden");
  $("btnImportLabel").textContent = "+ Import iRacing CSV / JSON";
  $("btnLoadSample").textContent = "Load Demo Season";

  if (classChanged) {
    try {
      const data = await api().get_state(state.activeSeason, nextClass);
      applyFullState(data);
    } catch (err) {
      showToast(`Failed to switch class: ${err}`, "error");
      return;
    }
  } else {
    syncClassChrome();
  }

  requestAnimationFrame(() => {
    if (state.evaluation) {
      renderDistributionChart(getActiveSeasonEval());
      renderTrendChart(state.evaluation);
    }
  });
}

// ── Post-Season Awards Engine UI ─────────────────────────────────────────────

async function refreshAwards() {
  if (!api()) return;
  try {
    const data = await api().get_awards(
      state.activeSeason,
      state.awardsClass,
      state.awardsMinRaces,
      state.awardsRespectInactive
    );
    state.awardsData = data;
    state.awardsClass = data.award_class;
    state.awardsMinRaces = data.min_races;
    renderAwards(data);
  } catch (err) {
    showToast(`Failed to compute post-season awards: ${err}`, "error");
  }
}

async function triggerBatchSeasonUpload() {
  try {
    const res = await api().pick_and_import_batch_files(state.activeSeason, state.activeClass);
    if (!res || res.cancelled) return;
    applyFullState(res);
    // If new GTP/LMP2/GT3 rounds were added and current awardsClass has 0 rounds, jump to an added class
    const added = (res.batch_summary && res.batch_summary.class_rounds_added) || {};
    const curBase = state.awardsClass === "GTD Pro" || state.awardsClass === "GTD" ? "GT3" : state.awardsClass;
    if ((res.class_counts?.[curBase] || 0) === 0) {
      if (added.GTP > 0) state.awardsClass = "GTP";
      else if (added.LMP2 > 0) state.awardsClass = "LMP2";
      else if (added.GT3 > 0) state.awardsClass = "GT3";
    }
    if (res.batch_summary && res.batch_summary.errors && res.batch_summary.errors.length) {
      showToast(`Some files had issues: ${res.batch_summary.errors[0]}`, "error");
    }
    if (state.workspace === "awards") {
      await refreshAwards();
    }
  } catch (err) {
    showToast(`Batch upload failed: ${err}`, "error");
  }
}

async function handleBatchDroppedFiles(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length) return;
  try {
    const payloads = await Promise.all(
      files.map(
        (file) =>
          new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () =>
              resolve({ filename: file.name, content: String(reader.result || "") });
            reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
            reader.readAsText(file);
          })
      )
    );
    const res = await api().import_batch_dropped_files(
      state.activeSeason,
      payloads,
      state.activeClass
    );
    applyFullState(res);
    const added = (res.batch_summary && res.batch_summary.class_rounds_added) || {};
    const curBase = state.awardsClass === "GTD Pro" || state.awardsClass === "GTD" ? "GT3" : state.awardsClass;
    if ((res.class_counts?.[curBase] || 0) === 0) {
      if (added.GTP > 0) state.awardsClass = "GTP";
      else if (added.LMP2 > 0) state.awardsClass = "LMP2";
      else if (added.GT3 > 0) state.awardsClass = "GT3";
    }
    if (res.batch_summary && res.batch_summary.errors && res.batch_summary.errors.length) {
      showToast(`Some dropped files failed: ${res.batch_summary.errors[0]}`, "error");
    }
    if (state.workspace === "awards") {
      await refreshAwards();
    }
  } catch (err) {
    showToast(`Batch drop import failed: ${err}`, "error");
  }
}

function renderAwards(data) {
  if (!data) return;
  const counts = data.class_counts || {};
  const totalRaces = data.total_races || 0;
  const maxRaces = Math.max(1, totalRaces);
  const minRaces = Math.max(1, Math.min(data.min_races || 1, maxRaces));
  const aclass = data.award_class || "GTP";
  const summary = data.summary || {};

  // Update class switcher pills & active state
  $("awardsActiveClassBadge").textContent = aclass;
  if ($("awPillGTP")) $("awPillGTP").textContent = String(counts.GTP ?? 0);
  if ($("awPillLMP2")) $("awPillLMP2").textContent = String(counts.LMP2 ?? 0);
  if ($("awPillGT3")) $("awPillGT3").textContent = String(counts.GT3 ?? 0);
  if ($("awPillGTDPro")) $("awPillGTDPro").textContent = String(counts["GTD Pro"] ?? 0);
  if ($("awPillGTD")) $("awPillGTD").textContent = String(counts.GTD ?? 0);

  document.querySelectorAll("#awardsClassButtons .award-cls-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.awardClass === aclass);
  });

  $("awardsClassHint").textContent =
    aclass === "GTD Pro" || aclass === "GTD"
      ? `Filters GT3 races to ${aclass} drivers (from League Roster / projected class) and re-ranks Start & Finish positions within ${aclass}.`
      : `Calculates all 5 post-season awards from included ${aclass} race sessions.`;

  // Update Min Races slider (scales strictly 1..X where X = uploaded/included races)
  const slider = $("awardsMinRacesSlider");
  slider.min = "1";
  slider.max = String(maxRaces);
  slider.value = String(minRaces);
  slider.disabled = totalRaces <= 1;

  $("awardsMinRacesVal").textContent = String(minRaces);
  $("awardsMinRacesMax").textContent = `of ${totalRaces}`;
  $("awardsMinRacesBadge").textContent = `${minRaces} / ${totalRaces}`;
  $("awardsSliderMaxTick").textContent = `${maxRaces} ${maxRaces === 1 ? "race" : "races"}`;
  $("awardsRespectInactive").checked = Boolean(data.respect_inactive);

  const halfVal = Math.max(1, Math.ceil(totalRaces / 2));
  $("btnAwardsMinHalf").textContent = `Half (${halfVal})`;
  $("btnAwardsMinAll").textContent = `All (${maxRaces})`;

  $("awardsEligibilityNote").innerHTML = totalRaces
    ? `<strong>${summary.eligible_drivers ?? 0}</strong> of <strong>${summary.total_drivers ?? 0}</strong> drivers eligible (≥ ${minRaces} ${minRaces === 1 ? "race" : "races"}) · ${summary.ineligible_drivers ?? 0} disqualified.<br><span style="color:var(--text-dim);">Applies to ALL awards (including P1 &amp; Clincher). Top-3 podium drivers are also ineligible for Surgeon, Infiltrator, Mr./Mrs. Consistent &amp; Best-of-the-Rest.</span>`
    : `Upload season race JSONs to configure minimum attendance (1 to total races).`;

  // Stage header
  const ovCount = data.override_count || 0;
  $("awardsStageTitle").textContent = `${data.season_name || state.activeSeason} · ${aclass}`;
  $("awardsStageMeta").textContent = `${totalRaces} included ${totalRaces === 1 ? "race" : "races"} · ${summary.total_drivers ?? 0} drivers · Min ${minRaces} race(s) for all awards${ovCount ? ` · ${ovCount} result override${ovCount === 1 ? "" : "s"}` : ""}`;

  // Sidebar rounds list (allows toggling individual rounds on/off right in Awards)
  renderAwardsRoundsList(data.base_sessions || [], data.base_series_class || "GTP");

  const hasData = totalRaces > 0 && (data.drivers || []).length > 0;
  $("awardsEmptyState").classList.toggle("hidden", hasData);
  $("awardsManualPanel").classList.toggle("hidden", !hasData);
  $("awardsCardsGrid").classList.toggle("hidden", !hasData);
  $("awardsDetailPanel").classList.toggle("hidden", !hasData);

  if (!hasData) {
    $("awardsEmptyTitle").textContent = `No Included Race Data for ${aclass} Yet`;
    $("awardsEmptyDesc").textContent =
      aclass === "GTD Pro" || aclass === "GTD"
        ? `Import GT3 race JSONs (or assign drivers to ${aclass} in League Roster) to evaluate ${aclass} awards.`
        : `Upload your season's iRacing JSON (or CSV) race files in one batch, or switch to a class with imported rounds.`;
    return;
  }

  renderAwardsManualControls(data);
  renderAwardsCards(data.awards || []);
  renderAwardsDetailTable(data);
}

let manualAwardsSaveTimer = null;
let manualAwardsBadgeTimer = null;

function renderAwardsManualControls(data) {
  const pool = data.participating_drivers || [];
  const ma = data.manual_awards || {};
  const podiumSet = new Set(
    [ma.first_place_key, ma.second_place_key, ma.third_place_key].filter(Boolean)
  );

  const buildOptsHtml = (list) =>
    `<option value="">— Select driver —</option>` +
    list
      .map((d) => {
        const sub = [
          `${d.races_count}r`,
          d.wins ? `${d.wins}W` : null,
          d.car_name ? d.car_name : null,
        ]
          .filter(Boolean)
          .join(" · ");
        return `<option value="${escapeHtml(d.driver_key)}">${escapeHtml(d.driver_name)} (${escapeHtml(sub)})</option>`;
      })
      .join("");

  const minReq = Math.max(1, Number(data.min_races || 1));
  const fullOptsHtml = buildOptsHtml(pool);
  const eligiblePool = pool.filter((d) => (d.races_count || 0) >= minReq);
  const rookieOptsHtml = buildOptsHtml(eligiblePool);
  const botrOptsHtml = buildOptsHtml(eligiblePool.filter((d) => !podiumSet.has(d.driver_key)));

  const selectPairs = [
    ["awManualFirst", ma.first_place_key || "", fullOptsHtml],
    ["awManualSecond", ma.second_place_key || "", fullOptsHtml],
    ["awManualThird", ma.third_place_key || "", fullOptsHtml],
    ["awManualRookie", ma.rookie_of_year_key || "", rookieOptsHtml],
    ["awManualBestOfRest", ma.best_of_rest_key || "", botrOptsHtml],
  ];

  for (const [id, val, html] of selectPairs) {
    const sel = $(id);
    if (!sel) continue;
    sel.innerHTML = html;
    sel.value = val;
  }

  const teamInput = $("awManualTeam");
  if (teamInput && document.activeElement !== teamInput) {
    teamInput.value = ma.team_champion || "";
  }
}

function readManualAwardsFromControls() {
  return {
    first_place_key: $("awManualFirst").value || "",
    second_place_key: $("awManualSecond").value || "",
    third_place_key: $("awManualThird").value || "",
    team_champion: $("awManualTeam").value.trim(),
    rookie_of_year_key: $("awManualRookie").value || "",
    best_of_rest_key: $("awManualBestOfRest").value || "",
  };
}

async function saveManualAwardsNow(silent = true) {
  if (!api()) return;
  try {
    const payload = readManualAwardsFromControls();
    const data = await api().save_manual_awards(
      state.activeSeason,
      state.awardsClass,
      payload,
      state.awardsMinRaces,
      state.awardsRespectInactive
    );
    state.awardsData = data;
    // Re-render cards, detail table, and Best-of-the-Rest dropdown live when Top-3 changes!
    renderAwards(data);
    const badge = $("awardsManualSavedBadge");
    if (badge) {
      badge.classList.remove("hidden");
      clearTimeout(manualAwardsBadgeTimer);
      manualAwardsBadgeTimer = setTimeout(() => badge.classList.add("hidden"), 1800);
    }
    if (!$("awardsGraphicModal").classList.contains("hidden")) {
      renderAwardsGraphicPreview();
    }
    if (!silent) {
      showToast("Saved Championship & Special Award selections.", "success");
    }
  } catch (err) {
    showToast(`Failed to save manual awards: ${err}`, "error");
  }
}

function scheduleManualAwardsSave() {
  clearTimeout(manualAwardsSaveTimer);
  manualAwardsSaveTimer = setTimeout(() => saveManualAwardsNow(true), 220);
}

function openAwardsGraphicStudio() {
  if (!state.awardsData || !(state.awardsData.total_races > 0)) {
    showToast("Upload season race JSONs first before exporting an Awards PNG.", "error");
    return;
  }
  $("awPngTitleInput").placeholder = `Auto (${state.awardsData.award_class.toUpperCase()} POST-SEASON AWARDS — ${state.activeSeason.toUpperCase()})`;
  openModal("awardsGraphicModal");
  renderAwardsGraphicPreview();
}

function getAwardsGraphicRenderOptions() {
  const theme = $("awPngThemeSelect").value || "imsa_class";
  $("awPngColorWrap").style.display = theme === "imsa_class" ? "" : "none";
  return {
    awardsData: state.awardsData,
    theme,
    colorMode: $("awPngColorSelect").value || "manufacturer",
    customTitle: $("awPngTitleInput").value.trim(),
    includeStatAwards: $("awPngIncludeStats").checked,
    showSubStats: $("awPngShowSub").checked,
    showManufacturerLogos: $("awPngShowLogos").checked,
  };
}

function renderAwardsGraphicPreview() {
  const opts = getAwardsGraphicRenderOptions();
  if (!opts.awardsData || !window.EORAwardsGraphic) return;
  window.EORAwardsGraphic.renderPostSeasonAwardsCanvas($("awPrCanvas"), opts);
}

function renderAwardsRoundsList(baseSessions, baseClass) {
  const list = $("awardsRoundsList");
  const incCount = baseSessions.filter((s) => s.included).length;
  $("awardsRoundsCountPill").textContent = String(incCount);

  if (!baseSessions.length) {
    list.innerHTML = `<div class="info-note">No ${escapeHtml(baseClass)} rounds imported in ${escapeHtml(state.activeSeason)} yet.</div>`;
    return;
  }

  list.innerHTML = baseSessions
    .map(
      (s) => `
      <div class="award-round-item ${s.included ? "" : "excluded"}" title="${escapeHtml(s.event_name)} (${s.event_date || "No date"})${s.override_note ? " · Override: " + escapeHtml(s.override_note) : ""}">
        <input type="checkbox" class="aw-round-toggle" data-id="${s.id}" ${s.included ? "checked" : ""} />
        <span class="award-round-text"><strong>R${s.round_number}</strong> ${escapeHtml(sessionTrackLabel(s))}</span>
        <span class="award-round-sub">${s.entry_count}d</span>
        <button type="button" class="award-round-override-btn ${s.has_override ? "has-override" : ""}" data-id="${s.id}" title="${s.has_override ? "Awards finish order overridden — click to edit or reset" : "Override post-race finishing order for Awards only"}">${s.has_override ? "⇅ ADJ" : "⇅"}</button>
      </div>`
    )
    .join("");

  list.querySelectorAll(".aw-round-toggle").forEach((cb) => {
    cb.addEventListener("change", async () => {
      try {
        const res = await api().update_session(
          state.activeSeason,
          Number(cb.dataset.id),
          { included: cb.checked },
          state.activeClass
        );
        applyFullState(res);
      } catch (err) {
        showToast(`Failed to toggle round: ${err}`, "error");
      }
    });
  });

  list.querySelectorAll(".award-round-override-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      openAwardsOverrideModal(Number(btn.dataset.id));
    });
  });
}

// ── Awards-Only Race Result Override (Drag-to-Reorder) ───────────────────────

async function openAwardsOverrideModal(sessionId = null) {
  const baseSessions = (state.awardsData && state.awardsData.base_sessions) || [];
  if (!baseSessions.length) {
    showToast("Upload season race JSONs first before overriding race results.", "error");
    return;
  }

  const targetId = sessionId || baseSessions[0].id;
  const sel = $("awOverrideSessionSelect");
  sel.innerHTML = baseSessions
    .map(
      (s) =>
        `<option value="${s.id}">Round ${s.round_number} — ${escapeHtml(sessionTrackLabel(s))}${s.has_override ? " ★ (Overridden)" : ""}</option>`
    )
    .join("");
  sel.value = String(targetId);

  openModal("awardsOverrideModal");
  await loadAwardsOverrideSession(targetId);
}

async function loadAwardsOverrideSession(sessionId) {
  try {
    const data = await api().get_awards_session_override(state.activeSeason, Number(sessionId));
    state.awardsOverrideSessionId = data.session_id;
    state.awardsOverrideEntries = (data.entries || []).map((e) => ({ ...e }));
    $("awOverrideNote").value = data.note || "";
    $("awOverrideSub").textContent =
      `Round ${data.round_number} (${data.series_class}) — ${data.track_name || data.event_name} · Drag drivers to re-order finishing positions (Awards Only)`;
    renderAwardsOverrideList();
  } catch (err) {
    showToast(`Failed to load round results: ${err}`, "error");
  }
}

function syncOverrideRowVisuals() {
  const listEl = $("awOverrideList");
  const rows = Array.from(listEl.querySelectorAll(".override-row"));
  let movedCount = 0;

  rows.forEach((row, idx) => {
    row.dataset.index = String(idx);
    const newPos = idx + 1;
    const offPos = Number(row.dataset.officialPos || newPos);
    const diff = offPos - newPos;
    if (diff !== 0) movedCount++;

    row.classList.toggle("is-moved", diff !== 0);
    row.classList.toggle("is-p1", newPos === 1);

    const posBadge = row.querySelector(".override-pos-badge");
    if (posBadge) {
      posBadge.textContent = `P${newPos}`;
      posBadge.className = `override-pos-badge ${newPos === 1 ? "pos-1" : newPos === 2 ? "pos-2" : newPos === 3 ? "pos-3" : ""}`;
    }

    const deltaPill = row.querySelector(".override-delta-pill");
    if (deltaPill) {
      if (diff > 0) {
        deltaPill.className = "override-delta-pill up";
        deltaPill.textContent = `Official P${offPos} → P${newPos} (+${diff})`;
        deltaPill.title = `Moved up from official P${offPos}`;
      } else if (diff < 0) {
        deltaPill.className = "override-delta-pill down";
        deltaPill.textContent = `Official P${offPos} → P${newPos} (${diff})`;
        deltaPill.title = `Dropped from official P${offPos}`;
      } else {
        deltaPill.className = "override-delta-pill same";
        deltaPill.textContent = `Official P${offPos}`;
        deltaPill.title = "Matches official iRacing finish";
      }
    }

    const upBtn = row.querySelector(".btn-ov-up");
    const downBtn = row.querySelector(".btn-ov-down");
    if (upBtn) {
      upBtn.dataset.index = String(idx);
      upBtn.disabled = idx === 0;
    }
    if (downBtn) {
      downBtn.dataset.index = String(idx);
      downBtn.disabled = idx === rows.length - 1;
    }
  });

  // Sync state.awardsOverrideEntries to match live DOM order
  const byKey = new Map((state.awardsOverrideEntries || []).map((e) => [e.driver_key, e]));
  state.awardsOverrideEntries = rows
    .map((r) => byKey.get(r.dataset.driverKey))
    .filter(Boolean);

  $("awOverrideStatusText").innerHTML = movedCount
    ? `<strong>${movedCount}</strong> position${movedCount === 1 ? "" : "s"} adjusted vs. official iRacing result · Drag any row to reorder further.`
    : `Matches official iRacing finishing order · Drag any row up or down (or click ▲/▼) to apply a post-race penalty.`;
}

let awOverrideSavedTimer = null;
let awOverrideNoteTimer = null;

async function autoSaveAwardsOverride() {
  if (!api() || !state.awardsOverrideSessionId) return;
  try {
    const orderKeys = (state.awardsOverrideEntries || []).map((e) => e.driver_key);
    const note = $("awOverrideNote").value.trim();
    const data = await api().save_awards_session_override(
      state.activeSeason,
      state.awardsOverrideSessionId,
      orderKeys,
      note,
      state.awardsClass,
      state.awardsMinRaces,
      state.awardsRespectInactive
    );
    state.awardsData = data;
    renderAwards(data);

    // Keep the round switcher dropdown labels synced with ★ (Overridden)
    const sel = $("awOverrideSessionSelect");
    const curVal = String(state.awardsOverrideSessionId);
    const baseSessions = data.base_sessions || [];
    sel.innerHTML = baseSessions
      .map(
        (s) =>
          `<option value="${s.id}">Round ${s.round_number} — ${escapeHtml(sessionTrackLabel(s))}${s.has_override ? " ★ (Overridden)" : ""}</option>`
      )
      .join("");
    sel.value = curVal;

    const badge = $("awOverrideSavedBadge");
    if (badge) {
      badge.classList.remove("hidden");
      clearTimeout(awOverrideSavedTimer);
      awOverrideSavedTimer = setTimeout(() => badge.classList.add("hidden"), 1800);
    }
  } catch (err) {
    showToast(`Auto-save override failed: ${err}`, "error");
  }
}

function renderAwardsOverrideList() {
  const listEl = $("awOverrideList");
  const entries = state.awardsOverrideEntries || [];
  if (!entries.length) {
    listEl.innerHTML = `<div class="empty-state" style="padding:20px;"><p>No drivers in this race session.</p></div>`;
    return;
  }

  listEl.innerHTML = entries
    .map((e, idx) => {
      const newPos = idx + 1;
      const offPos = e.official_finish_pos;
      const clsTag = e.league_class
        ? `<span class="class-badge ${e.league_class === "GTD Pro" ? "class-pro" : "class-gtd"}" style="font-size:10px;padding:1px 5px;">${escapeHtml(e.league_class)}</span>`
        : "";
      const inactTag = e.active === false ? `<span class="badge badge-prov">INACTIVE</span>` : "";

      return `
        <div class="override-row"
             draggable="true"
             data-driver-key="${escapeHtml(e.driver_key)}"
             data-official-pos="${offPos}"
             data-index="${idx}">
          <div class="override-grip" title="Drag to reorder">⋮⋮</div>
          <div class="override-pos-badge">P${newPos}</div>
          <div class="override-drv-main">
            <div class="override-drv-name">
              <span>${escapeHtml(e.driver_name)}</span>
              ${clsTag}
              ${inactTag}
            </div>
            <div class="override-drv-sub">${escapeHtml(e.car_name || "Race Entry")}</div>
          </div>
          <div><span class="override-delta-pill same">Official P${offPos}</span></div>
          <div class="override-stats-col">
            Start P${e.start_pos ?? "?"} · ${e.incidents}x · ${e.laps_completed}L
          </div>
          <div class="override-nudge-btns">
            <button type="button" class="override-nudge-btn btn-ov-up" data-index="${idx}" title="Move up 1 position">▲</button>
            <button type="button" class="override-nudge-btn btn-ov-down" data-index="${idx}" title="Move down 1 position">▼</button>
          </div>
        </div>`;
    })
    .join("");

  syncOverrideRowVisuals();

  // Wire in-place DOM drag-and-drop so the dragged node stays attached (zero WebView2 drag cancel!)
  let draggedRow = null;
  let dragChanged = false;
  listEl.querySelectorAll(".override-row").forEach((row) => {
    row.addEventListener("dragstart", (ev) => {
      draggedRow = row;
      dragChanged = false;
      state.awardsOverrideDragKey = row.dataset.driverKey;
      ev.dataTransfer.effectAllowed = "move";
      ev.dataTransfer.setData("text/plain", row.dataset.driverKey);
      requestAnimationFrame(() => row.classList.add("is-dragging"));
    });

    row.addEventListener("dragover", (ev) => {
      if (!draggedRow || draggedRow === row) return;
      ev.preventDefault();
      ev.dataTransfer.dropEffect = "move";

      const rect = row.getBoundingClientRect();
      const after = ev.clientY > rect.top + rect.height / 2;
      if (after) {
        if (row.nextSibling !== draggedRow) {
          listEl.insertBefore(draggedRow, row.nextSibling);
          dragChanged = true;
          syncOverrideRowVisuals();
        }
      } else {
        if (row.previousSibling !== draggedRow) {
          listEl.insertBefore(draggedRow, row);
          dragChanged = true;
          syncOverrideRowVisuals();
        }
      }
    });

    row.addEventListener("drop", (ev) => {
      if (!draggedRow) return;
      ev.preventDefault();
      ev.stopPropagation();
    });

    row.addEventListener("dragend", () => {
      if (draggedRow) draggedRow.classList.remove("is-dragging");
      draggedRow = null;
      state.awardsOverrideDragKey = null;
      syncOverrideRowVisuals();
      if (dragChanged) {
        dragChanged = false;
        autoSaveAwardsOverride();
      }
    });
  });

  listEl.querySelectorAll(".btn-ov-up").forEach((btn) => {
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const row = btn.closest(".override-row");
      if (row && row.previousElementSibling) {
        listEl.insertBefore(row, row.previousElementSibling);
        syncOverrideRowVisuals();
        autoSaveAwardsOverride();
      }
    });
  });

  listEl.querySelectorAll(".btn-ov-down").forEach((btn) => {
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const row = btn.closest(".override-row");
      if (row && row.nextElementSibling) {
        listEl.insertBefore(row.nextElementSibling, row);
        syncOverrideRowVisuals();
        autoSaveAwardsOverride();
      }
    });
  });
}

function renderAwardsCards(awards) {
  const grid = $("awardsCardsGrid");
  grid.innerHTML = awards
    .map((aw) => {
      const winners = aw.winners && aw.winners.length ? aw.winners : aw.winner ? [aw.winner] : [];
      const winner = winners[0] || null;
      const isSelected = state.awardsTab === aw.id;
      const isTie = Boolean(aw.has_tie && winners.length > 1);
      const topRows = (aw.leaderboard || []).slice(0, Math.max(3, winners.length));
      const minPill = aw.uses_min_races
        ? `<span class="badge badge-prov" title="Requires at least ${aw.min_races_applied} race(s)${aw.excludes_top3 ? " · Top-3 Podium ineligible" : ""}">Min ${aw.min_races_applied}r${aw.excludes_top3 ? " · No Top 3" : ""}</span>`
        : `<span class="badge badge-prov" title="Season total across all rounds">Season Total</span>`;

      let winnerHtml = "";
      if (!winner) {
        winnerHtml = `
          <div class="award-winner-box">
            <div class="award-winner-label"><span>No Eligible Winner</span></div>
            <div class="award-winner-car" style="margin:6px 0 0;">Lower the Minimum Races slider or check session / Top-3 selections.</div>
          </div>`;
      } else if (isTie) {
        const coWinnersRows = winners
          .map(
            (w) => `
            <div class="award-cowinner-item">
              <span class="award-cowinner-name" title="${escapeHtml(w.driver_name)}">${escapeHtml(w.driver_name)}</span>
              <span class="award-cowinner-car" title="${escapeHtml(w.car_name || state.awardsClass)}">${escapeHtml(w.car_name || `${w.races_count}r`)}</span>
            </div>`
          )
          .join("");
        winnerHtml = `
          <div class="award-winner-box">
            <div class="award-winner-label">
              <span>🥇 Co-Winners (${winners.length}-Way Tie)</span>
              <span class="badge badge-amber">TIE</span>
            </div>
            <div class="award-cowinner-list">${coWinnersRows}</div>
            <div class="award-winner-stat">
              <span class="award-hero-val">${escapeHtml(winner.primary_display)}</span>
              <span class="award-secondary-val">All ${winners.length} tied winners shown</span>
            </div>
          </div>`;
      } else {
        winnerHtml = `
          <div class="award-winner-box">
            <div class="award-winner-label">
              <span>🥇 Projected Winner</span>
              <span>${winner.races_count} ${winner.races_count === 1 ? "race" : "races"}</span>
            </div>
            <div class="award-winner-name" title="${escapeHtml(winner.driver_name)}">${escapeHtml(winner.driver_name)}</div>
            <div class="award-winner-car">${escapeHtml(winner.car_name || state.awardsClass)}</div>
            <div class="award-winner-stat">
              <span class="award-hero-val">${escapeHtml(winner.primary_display)}</span>
              <span class="award-secondary-val">${escapeHtml(winner.secondary_display)}</span>
            </div>
          </div>`;
      }

      const podiumHtml = topRows.length > 1
        ? `<div class="award-podium-list">
            ${topRows
              .map(
                (row) => `
              <div class="award-podium-row">
                <div class="award-podium-row-left">
                  <span class="award-podium-rank">${row.is_winner ? (isTie ? "T1" : "#1") : `#${row.rank}`}</span>
                  <span class="award-podium-name">${escapeHtml(row.driver_name)}</span>
                </div>
                <span class="award-podium-stat">${escapeHtml(row.primary_display)}</span>
              </div>`
              )
              .join("")}
          </div>`
        : "";

      return `
        <article class="award-card ${isSelected ? "selected" : ""}" data-award-id="${escapeHtml(aw.id)}" data-accent="${escapeHtml(aw.accent)}">
          <div class="award-card-head">
            <div class="award-card-title-group">
              <div class="award-icon">${escapeHtml(aw.icon)}</div>
              <div>
                <div class="award-card-name">${escapeHtml(aw.name)}</div>
                <div class="award-card-sub">${escapeHtml(aw.subtitle)}</div>
              </div>
            </div>
            ${minPill}
          </div>
          ${winnerHtml}
          ${podiumHtml}
        </article>`;
    })
    .join("");

  grid.querySelectorAll(".award-card").forEach((card) => {
    card.addEventListener("click", () => {
      state.awardsTab = card.dataset.awardId;
      syncAwardsTabButtons();
      renderAwardsCards(state.awardsData.awards || []);
      renderAwardsDetailTable(state.awardsData);
    });
  });
}

function syncAwardsTabButtons() {
  document.querySelectorAll("#awardsDetailTabs .awards-tab-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.awardsTab === state.awardsTab);
  });
}

function renderFinishSequenceHtml(history, worstFinish) {
  if (!history || !history.length) return `<span style="color:var(--text-dim);">--</span>`;
  return `<div class="finish-seq">${history
    .map((r) => {
      if (r.finish_pos === null || r.finish_pos === undefined) {
        return `<span class="fin-chip" title="R${r.round_number} ${escapeHtml(r.track_name || r.event_name)}">--</span>`;
      }
      const cls = [];
      if (r.finish_pos === 1) cls.push("fin-win");
      else if (r.finish_pos <= 3) cls.push("fin-podium");
      if (worstFinish !== null && worstFinish !== undefined && r.finish_pos === worstFinish && history.length > 1) {
        cls.push("fin-worst");
      }
      if (r.is_pole) cls.push("fin-pole");
      const tip = `R${r.round_number} ${r.track_name || r.event_name}: Start P${r.start_pos ?? "?"} → Fin P${r.finish_pos} (${r.incidents}x)`;
      return `<span class="fin-chip ${cls.join(" ")}" title="${escapeHtml(tip)}">P${r.finish_pos}</span>`;
    })
    .join("")}</div>`;
}

function renderAwardsDetailTable(data) {
  syncAwardsTabButtons();
  const q = state.awardsSearch.trim().toLowerCase();
  const tab = state.awardsTab;
  const thead = $("awardsThead");
  const tbody = $("awardsTbody");
  const metaBar = $("awardsTabMetaBar");

  if (tab === "matrix") {
    metaBar.classList.add("hidden");
    let drivers = (data.drivers || []).filter((d) => {
      if (state.awardsFilter === "eligible" && !d.eligible) return false;
      if (q) {
        const hay = `${d.driver_name} ${d.car_name || ""} ${d.cust_id || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sf = state.awardsSortField;
    const dir = state.awardsSortAsc ? 1 : -1;
    drivers.sort((a, b) => {
      const va = a[sf];
      const vb = b[sf];
      if (typeof va === "string" || typeof vb === "string") {
        return String(va || "zzz").localeCompare(String(vb || "zzz")) * dir;
      }
      const na = va === null || va === undefined ? (dir > 0 ? 999999 : -999999) : Number(va);
      const nb = vb === null || vb === undefined ? (dir > 0 ? 999999 : -999999) : Number(vb);
      return (na - nb) * dir;
    });

    thead.innerHTML = `
      <tr>
        <th data-aw-sort="driver_name">Driver</th>
        <th data-aw-sort="races_count" class="num">Races</th>
        <th data-aw-sort="poles" class="num">Poles</th>
        <th data-aw-sort="wins" class="num">Wins</th>
        <th data-aw-sort="avg_incidents" class="num">Avg Inc</th>
        <th data-aw-sort="avg_pos_delta" class="num">Avg +/-</th>
        <th data-aw-sort="worst_finish" class="num">Worst Fin</th>
        <th data-aw-sort="avg_finish_pos" class="num">Avg Fin</th>
        <th>Season Finishes (Blue underline = Pole · Red = Worst)</th>
      </tr>`;

    thead.querySelectorAll("th[data-aw-sort]").forEach((th) => {
      th.addEventListener("click", () => {
        const f = th.dataset.awSort;
        if (state.awardsSortField === f) {
          state.awardsSortAsc = !state.awardsSortAsc;
        } else {
          state.awardsSortField = f;
          state.awardsSortAsc =
            f === "driver_name" ||
            f === "avg_incidents" ||
            f === "worst_finish" ||
            f === "avg_finish_pos";
        }
        renderAwardsDetailTable(state.awardsData);
      });
    });

    tbody.innerHTML = drivers.length
      ? drivers
          .map((d) => {
            const deltaCls =
              d.avg_pos_delta === null
                ? ""
                : d.avg_pos_delta > 0
                  ? "delta-pos"
                  : d.avg_pos_delta < 0
                    ? "delta-neg"
                    : "";
            return `
            <tr style="${d.eligible ? "" : "opacity:0.6;"}">
              <td>
                <div class="driver-cell-name">
                  <span>${escapeHtml(d.driver_name)}</span>
                  ${
                    d.in_top3_podium
                      ? `<span class="badge badge-amber" title="Championship Top-3 Podium (ineligible for Surgeon, Infiltrator, Mr./Mrs. Consistent & Best-of-the-Rest)">${d.podium_rank === 1 ? "🥇 1ST" : d.podium_rank === 2 ? "🥈 2ND" : "🥉 3RD"}</span>`
                      : ""
                  }
                  ${d.eligible ? "" : `<span class="badge badge-prov" title="Below minimum ${data.min_races} race(s) for average/consistency awards">&lt; MIN</span>`}
                </div>
                <div class="driver-cell-sub">${escapeHtml(d.car_name || data.award_class)}</div>
              </td>
              <td class="num"><strong>${d.races_count}</strong> / ${data.total_races}</td>
              <td class="num" style="color:${d.poles > 0 ? "#7dd3fc" : "var(--text-dim)"};font-weight:${d.poles > 0 ? "700" : "400"};">${d.poles}</td>
              <td class="num" style="color:${d.wins > 0 ? "#fcd34d" : "var(--text-dim)"};font-weight:${d.wins > 0 ? "700" : "400"};">
                <div>${d.wins}</div>
                <div class="score-sub">${d.podiums} pod</div>
              </td>
              <td class="num">
                <div><strong>${d.avg_incidents.toFixed(2)}x</strong></div>
                <div class="score-sub">${d.total_incidents}x (${d.inc_per_lap.toFixed(3)}/L)</div>
              </td>
              <td class="num ${deltaCls}">
                <div><strong>${d.avg_pos_delta !== null ? `${d.avg_pos_delta >= 0 ? "+" : ""}${d.avg_pos_delta.toFixed(2)}` : "--"}</strong></div>
                <div class="score-sub">${d.total_pos_delta >= 0 ? "+" : ""}${d.total_pos_delta} tot</div>
              </td>
              <td class="num">
                <div><strong>${d.worst_finish !== null ? `P${d.worst_finish}` : "--"}</strong></div>
                <div class="score-sub">Best ${d.best_finish !== null ? `P${d.best_finish}` : "--"}</div>
              </td>
              <td class="num">${d.avg_finish_pos !== null ? `P${d.avg_finish_pos.toFixed(2)}` : "--"}</td>
              <td>${renderFinishSequenceHtml(d.history, d.worst_finish)}</td>
            </tr>`;
          })
          .join("")
      : `<tr><td colspan="9" style="text-align:center;color:var(--text-dim);padding:24px;">No drivers match the current filter.</td></tr>`;
    return;
  }

  // Individual Award Contender Leaderboard
  const aw = (data.awards || []).find((a) => a.id === tab);
  if (!aw) return;

  metaBar.classList.remove("hidden");
  const podiumExclNote =
    aw.excludes_top3 && aw.podium_excluded_count > 0
      ? ` · Top-3 excluded: <strong>${escapeHtml((aw.podium_excluded_names || []).join(", "))}</strong>`
      : aw.excludes_top3
        ? " · Top-3 Podium ineligible"
        : "";
  metaBar.innerHTML = `
    <div>
      <strong>${escapeHtml(aw.name)}</strong> — ${escapeHtml(aw.subtitle)}
      ${aw.uses_min_races ? ` · <span style="color:#fde68a;">Min ${aw.min_races_applied} race(s)</span> (${aw.ineligible_count} excluded)` : " · Full-season total"}${podiumExclNote}
    </div>
    <div style="color:var(--text-dim);">${escapeHtml(aw.tiebreaker_note)}</div>`;

  let rows = (aw.leaderboard || []).filter((r) => {
    if (!q) return true;
    const hay = `${r.driver_name} ${r.car_name || ""} ${r.cust_id || ""}`.toLowerCase();
    return hay.includes(q);
  });

  const detailHeader =
    aw.id === "p1"
      ? "Pole Rounds"
      : aw.id === "clincher"
        ? "Winning Rounds"
        : aw.id === "surgeon"
          ? "Incidents Breakdown"
          : aw.id === "infiltrator"
            ? "Avg Start → Avg Finish"
            : "Season Finish Sequence (Worst Highlighted)";

  thead.innerHTML = `
    <tr>
      <th class="num">#</th>
      <th>Driver</th>
      <th class="num">Races</th>
      <th class="num">Award Metric</th>
      <th>Tie-Breaker &amp; Context</th>
      <th>${detailHeader}</th>
    </tr>`;

  tbody.innerHTML = rows.length
    ? rows
        .map((r) => {
          let detailCell = "";
          if (aw.id === "p1") {
            detailCell = (r.pole_rounds || []).length
              ? r.pole_rounds.map((lbl) => `<span class="fin-chip fin-podium">${escapeHtml(lbl)}</span>`).join(" ")
              : "--";
          } else if (aw.id === "clincher") {
            detailCell = (r.win_rounds || []).length
              ? r.win_rounds.map((lbl) => `<span class="fin-chip fin-win">${escapeHtml(lbl)}</span>`).join(" ")
              : "--";
          } else if (aw.id === "surgeon") {
            detailCell = (r.history || [])
              .map(
                (h) =>
                  `<span class="fin-chip ${h.incidents === 0 ? "fin-podium" : ""}" title="R${h.round_number} ${escapeHtml(h.track_name || h.event_name)}">R${h.round_number}: ${h.incidents}x</span>`
              )
              .join(" ");
          } else if (aw.id === "infiltrator") {
            detailCell = (r.history || [])
              .map((h) => {
                const d = h.pos_delta;
                const dStr = d === null ? "--" : `${d >= 0 ? "+" : ""}${d}`;
                const cls = d > 0 ? "fin-podium" : d < 0 ? "fin-worst" : "";
                return `<span class="fin-chip ${cls}" title="R${h.round_number} ${escapeHtml(h.track_name || h.event_name)}: P${h.start_pos ?? "?"} → P${h.finish_pos ?? "?"}">R${h.round_number}: ${dStr}</span>`;
              })
              .join(" ");
          } else {
            detailCell = renderFinishSequenceHtml(r.history, r.worst_finish);
          }

          return `
            <tr class="${r.is_winner ? "row-bubble" : ""}">
              <td class="num" style="font-weight:700;color:${r.is_winner ? "#fde68a" : "var(--text-muted)"};">${r.rank === 1 ? "🥇" : r.rank === 2 ? "🥈" : r.rank === 3 ? "🥉" : r.rank}</td>
              <td>
                <div class="driver-cell-name">
                  <span>${escapeHtml(r.driver_name)}</span>
                  ${r.tie_on_primary ? `<span class="badge badge-amber">TIED</span>` : ""}
                </div>
                <div class="driver-cell-sub">${escapeHtml(r.car_name || data.award_class)}</div>
              </td>
              <td class="num">${r.races_count} / ${data.total_races}</td>
              <td class="num"><strong>${escapeHtml(r.primary_display)}</strong></td>
              <td style="color:var(--text-muted);font-size:12px;">${escapeHtml(r.secondary_display)}</td>
              <td><div class="finish-seq">${detailCell}</div></td>
            </tr>`;
        })
        .join("")
    : `<tr><td colspan="6" style="text-align:center;color:var(--text-dim);padding:24px;">No eligible contenders for this award yet.</td></tr>`;
}

async function exportAwardsReport(fmt) {
  try {
    const res = await api().export_awards(
      state.activeSeason,
      fmt,
      state.awardsClass,
      state.awardsMinRaces,
      state.awardsRespectInactive
    );
    if (fmt === "discord" && res.ok) {
      $("discordModal").querySelector(".modal-header h2").textContent = "Discord Post-Season Awards";
      $("discordTextarea").value = res.text;
      openModal("discordModal");
    } else if (res.ok && res.path) {
      showToast(`Exported awards report to ${res.path}`, "success");
    }
  } catch (err) {
    showToast(`Awards export failed: ${err}`, "error");
  }
}

function syncPreseasonControls(cfg) {
  const wp = Number(cfg.weight_pace ?? 70);
  const wi = Number(cfg.weight_irating ?? 30);
  const tot = Math.max(wp + wi, 0.0001);
  const pp = (wp / tot) * 100;
  const pi = (wi / tot) * 100;

  $("ps_weight_pace").value = wp;
  $("ps_weight_irating").value = wi;
  $("psValWPace").textContent = wp.toFixed(0);
  $("psPctWPace").textContent = `(${pp.toFixed(0)}%)`;
  $("psValWIrating").textContent = wi.toFixed(0);
  $("psPctWIrating").textContent = `(${pi.toFixed(0)}%)`;
  $("psWbPace").style.width = `${pp}%`;
  $("psWbIrating").style.width = `${pi}%`;

  const psIrOn = wi > 0;
  if (psIrOn) {
    try { localStorage.setItem("eor_last_ps_irating_weight", String(Math.round(wi))); } catch (_) {}
  }
  const psIrToggle = $("togglePsIncludeIrating");
  if (psIrToggle) {
    psIrToggle.checked = psIrOn;
    $("psIrToggleState").textContent = psIrOn ? "ON" : "OFF";
    $("psIrToggleWrap").classList.toggle("is-on", psIrOn);
  }

  $("ps_pace_metric").value = cfg.pace_metric || "best_lap";
  $("ps_pace_ceiling_pct").value = cfg.pace_ceiling_pct ?? 4.0;
  $("ps_pace_reference_mode").value = cfg.pace_reference_mode || "pole";

  const irMode = cfg.irating_mode || "fixed_range";
  $("ps_irating_mode").value = irMode;
  $("ps_irating_floor").value = cfg.irating_floor ?? 1000;
  $("ps_irating_ceiling").value = cfg.irating_ceiling ?? 4500;
  $("psCtrlIratingRange").classList.toggle("hidden", irMode !== "fixed_range");

  document.querySelectorAll("#psGoalpostModeButtons .seg-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.mode === cfg.goalpost_mode);
  });
  $("psGpCtrlPercentile").classList.toggle("hidden", cfg.goalpost_mode !== "percentile");
  $("psGpCtrlStddev").classList.toggle("hidden", cfg.goalpost_mode !== "stddev");
  $("psGpCtrlManual").classList.toggle("hidden", cfg.goalpost_mode !== "manual");
  $("psGpCtrlGap").classList.toggle("hidden", cfg.goalpost_mode !== "natural_gap");

  $("ps_pro_percentile_pct").value = cfg.pro_percentile_pct ?? 40;
  $("psValProPct").textContent = `${Number(cfg.pro_percentile_pct ?? 40).toFixed(0)}%`;

  $("ps_stddev_offset").value = cfg.stddev_offset ?? 0.15;
  const sd = Number(cfg.stddev_offset ?? 0.15);
  $("psValStdOffset").textContent = `${sd >= 0 ? "+" : ""}${sd.toFixed(2)}σ`;

  $("ps_manual_cutoff").value = cfg.manual_cutoff ?? 70;
  $("psValManualCutoff").textContent = Number(cfg.manual_cutoff ?? 70).toFixed(1);

  $("ps_bubble_margin").value = cfg.bubble_margin ?? 2.5;
  $("psValBubbleMargin").textContent = `±${Number(cfg.bubble_margin ?? 2.5).toFixed(1)}`;

  $("ps_history_mode").value = cfg.history_mode || "all";
  $("psCtrlRollingWindow").classList.toggle("hidden", cfg.history_mode !== "rolling");
  $("ps_rolling_window").value = cfg.rolling_window ?? 5;
  $("psValRolling").textContent = cfg.rolling_window ?? 5;
  $("ps_drop_worst_sessions").value = String(cfg.drop_worst_sessions ?? 0);
  $("ps_min_sessions_for_goalpost").value = cfg.min_sessions_for_goalpost ?? 1;
}

function readPreseasonConfigFromControls() {
  return {
    ...state.preseasonConfig,
    weight_pace: Number($("ps_weight_pace").value),
    weight_irating: Number($("ps_weight_irating").value),
    pace_metric: $("ps_pace_metric").value,
    pace_ceiling_pct: Number($("ps_pace_ceiling_pct").value) || 4.0,
    pace_reference_mode: $("ps_pace_reference_mode").value,
    irating_mode: $("ps_irating_mode").value,
    irating_floor: Number($("ps_irating_floor").value) || 0,
    irating_ceiling: Number($("ps_irating_ceiling").value) || 4500,
    pro_percentile_pct: Number($("ps_pro_percentile_pct").value),
    stddev_offset: Number($("ps_stddev_offset").value),
    manual_cutoff: Number($("ps_manual_cutoff").value),
    bubble_margin: Number($("ps_bubble_margin").value),
    history_mode: $("ps_history_mode").value,
    rolling_window: Number($("ps_rolling_window").value),
    drop_worst_sessions: Number($("ps_drop_worst_sessions").value),
    min_sessions_for_goalpost: Math.max(1, Number($("ps_min_sessions_for_goalpost").value) || 1),
  };
}

function schedulePreseasonPreview() {
  state.preseasonConfig = readPreseasonConfigFromControls();
  syncPreseasonControls(state.preseasonConfig);
  clearTimeout(psPreviewTimer);
  psPreviewTimer = setTimeout(async () => {
    try {
      const res = await api().preview_preseason_config(
        state.activeSeason,
        state.preseasonConfig
      );
      state.preseasonEvaluation = res.preseason_evaluation;
      if (res.preseason_session_evaluations) {
        state.preseasonSessionEvaluations = res.preseason_session_evaluations;
      }
      renderPreseasonEvaluation(getActivePreseasonEval());
    } catch (err) {
      console.error(err);
    }
  }, 35);
}

async function commitPreseasonSave() {
  clearTimeout(psPreviewTimer);
  state.preseasonConfig = readPreseasonConfigFromControls();
  syncPreseasonControls(state.preseasonConfig);
  try {
    const res = await api().save_preseason_config(
      state.activeSeason,
      state.preseasonConfig
    );
    state.preseasonEvaluation = res.preseason_evaluation;
    if (res.preseason_session_evaluations) {
      state.preseasonSessionEvaluations = res.preseason_session_evaluations;
    }
    renderPreseasonEvaluation(getActivePreseasonEval());
  } catch (err) {
    showToast(`Error saving pre-season settings: ${err}`, "error");
  }
}

function renderPreseasonEvaluation(ev) {
  if (!ev) return;
  const gp = ev.goalpost;
  const sum = ev.summary;

  $("preseasonTabPill").textContent = String(state.preseasonSessions.length);
  $("psSessionCountPill").textContent = String(state.preseasonSessions.length);
  $("psBadgeCutoffLive").textContent = `${gp.cutoff.toFixed(1)} pts`;
  $("psGoalpostExplanation").textContent = gp.explanation;

  $("psKpiCutoff").textContent = sum.total_drivers ? `${gp.cutoff.toFixed(2)}` : "--";
  $("psKpiCutoffSub").textContent = sum.total_drivers
    ? `Mean ${gp.mean.toFixed(1)} · Med ${gp.median.toFixed(1)} · σ ${gp.stdev.toFixed(1)}`
    : "No test sessions scored";

  $("psKpiProCount").textContent = String(sum.pro_count);
  const proPct = sum.total_drivers ? ((sum.pro_count / sum.total_drivers) * 100).toFixed(0) : 0;
  $("psKpiProPct").textContent = `${proPct}% of ${sum.total_drivers} drivers`;

  $("psKpiGtdCount").textContent = String(sum.gtd_count);
  const gtdPct = sum.total_drivers ? ((sum.gtd_count / sum.total_drivers) * 100).toFixed(0) : 0;
  $("psKpiGtdPct").textContent = `${gtdPct}% of ${sum.total_drivers} drivers`;

  $("psKpiBubbleCount").textContent = String(sum.bubble_count);
  $("psKpiBubbleSub").textContent = `Within ±${Number(ev.config.bubble_margin).toFixed(1)} pts`;

  $("psKpiSessionsCount").textContent = String(sum.sessions_included);
  $("psKpiSessionsSub").textContent = `${ev.effective_weights.pace_pct.toFixed(0)}% Pace / ${ev.effective_weights.irating_pct.toFixed(0)}% iR`;

  renderPreseasonDistributionChart(ev);
  renderPreseasonTrendChart(state.preseasonEvaluation || ev);
  renderPreseasonTable(ev);
}

function renderPreseasonDistributionChart(ev) {
  const svg = $("psDistChartSvg");
  const wrap = $("psDistChartWrap");
  const width = Math.max(wrap.clientWidth || 640, 320);
  const height = Math.max(wrap.clientHeight || 225, 180);
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);

  const drivers = ev.drivers || [];
  if (!drivers.length) {
    svg.innerHTML = `
      <text x="${width / 2}" y="${height / 2}" text-anchor="middle" fill="#647692" font-size="13">
        Import a Pre-Season Testing CSV/JSON or click "Load Sample Test" to see Pace + iRating ballpark splits
      </text>`;
    return;
  }

  const gp = ev.goalpost;
  const cutoff = gp.cutoff;
  const bubble = Number(ev.config.bubble_margin) || 0;

  const scores = drivers.map((d) => d.final_score);
  const rawMin = Math.min(...scores, cutoff - bubble);
  const rawMax = Math.max(...scores, cutoff + bubble);
  const pad = Math.max((rawMax - rawMin) * 0.12, 4);
  const xMin = Math.max(50, Math.floor(rawMin - pad));
  const xMax = Math.min(100, Math.ceil(rawMax + pad));
  const xSpan = Math.max(xMax - xMin, 5);

  const ml = 38;
  const mr = 24;
  const mt = 32;
  const mb = 30;
  const plotW = width - ml - mr;
  const plotH = height - mt - mb;

  const xOf = (score) => ml + ((score - xMin) / xSpan) * plotW;
  const scoreOfX = (px) => Math.max(50, Math.min(100, xMin + ((px - ml) / plotW) * xSpan));

  const cutX = xOf(cutoff);
  const bLeftX = xOf(Math.max(xMin, cutoff - bubble));
  const bRightX = xOf(Math.min(xMax, cutoff + bubble));
  const meanX = xOf(gp.mean);

  const sortedByScore = [...drivers].sort((a, b) => a.final_score - b.final_score);
  const placed = [];
  const radius = drivers.length > 35 ? 6 : 7.5;
  const minDist = radius * 2.35;
  const centerY = mt + plotH * 0.54;

  for (const d of sortedByScore) {
    const cx = xOf(d.final_score);
    let bestY = centerY;
    for (let step = 0; step < 18; step++) {
      const sign = step % 2 === 0 ? 1 : -1;
      const tier = Math.ceil(step / 2);
      const candY = centerY + sign * tier * (radius * 2.15);
      if (candY < mt + radius + 4 || candY > mt + plotH - radius - 4) continue;
      if (!placed.some((p) => Math.hypot(p.x - cx, p.y - candY) < minDist)) {
        bestY = candY;
        break;
      }
    }
    placed.push({ d, x: cx, y: bestY });
  }

  let gridHtml = "";
  for (let i = 0; i <= 6; i++) {
    const val = xMin + (xSpan * i) / 6;
    const gx = xOf(val);
    gridHtml += `
      <line x1="${gx.toFixed(1)}" y1="${mt}" x2="${gx.toFixed(1)}" y2="${mt + plotH}" stroke="#1f2b40" stroke-dasharray="3 3" />
      <text x="${gx.toFixed(1)}" y="${height - 10}" text-anchor="middle" fill="#647692" font-size="11" font-family="Consolas, monospace">${val.toFixed(0)}</text>`;
  }

  const nodesHtml = placed
    .map(({ d, x, y }) => {
      const isPro = d.assigned_class === "GTD Pro";
      const fill = isPro ? "#ef4444" : "#10b981";
      const stroke = d.on_bubble ? "#fbbf24" : d.is_locked ? "#a5b4fc" : "#0b0f17";
      const strokeW = d.on_bubble || d.is_locked ? 2.4 : 1.5;
      const initials = d.driver_name
        .split(/\s+/)
        .map((w) => w[0] || "")
        .join("")
        .slice(0, 2)
        .toUpperCase();
      return `
        <g class="ps-drv-node" data-driver-key="${escapeHtml(d.driver_key)}" style="cursor: pointer;">
          <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${radius}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeW}" />
          ${
            radius >= 7
              ? `<text x="${x.toFixed(1)}" y="${(y + 3).toFixed(1)}" text-anchor="middle" fill="#fff" font-size="7.5" font-weight="700" pointer-events="none">${escapeHtml(initials)}</text>`
              : ""
          }
        </g>`;
    })
    .join("");

  svg.innerHTML = `
    <rect x="${ml}" y="${mt}" width="${Math.max(0, cutX - ml).toFixed(1)}" height="${plotH}" fill="rgba(16, 185, 129, 0.07)" />
    <rect x="${cutX.toFixed(1)}" y="${mt}" width="${Math.max(0, ml + plotW - cutX).toFixed(1)}" height="${plotH}" fill="rgba(239, 68, 68, 0.08)" />
    ${bubble > 0 ? `<rect x="${bLeftX.toFixed(1)}" y="${mt}" width="${Math.max(0, bRightX - bLeftX).toFixed(1)}" height="${plotH}" fill="rgba(245, 158, 11, 0.13)" />` : ""}
    <text x="${ml + 8}" y="${mt + 15}" fill="#34d399" font-size="10.5" font-weight="700" opacity="0.85">◀ PROJECTED GTD</text>
    <text x="${ml + plotW - 8}" y="${mt + 15}" text-anchor="end" fill="#f87171" font-size="10.5" font-weight="700" opacity="0.85">PROJECTED PRO ▶</text>
    ${gridHtml}
    <line x1="${ml}" y1="${mt + plotH}" x2="${ml + plotW}" y2="${mt + plotH}" stroke="#324461" />
    <line x1="${meanX.toFixed(1)}" y1="${mt}" x2="${meanX.toFixed(1)}" y2="${mt + plotH}" stroke="#94a3b8" stroke-width="1.2" stroke-dasharray="4 4" opacity="0.65" />
    <text x="${meanX.toFixed(1)}" y="${mt - 14}" text-anchor="middle" fill="#94a3b8" font-size="9.5">Mean ${gp.mean.toFixed(1)}</text>
    ${nodesHtml}
    <g id="psGoalpostHandle" style="cursor: ew-resize;">
      <line x1="${cutX.toFixed(1)}" y1="${mt - 4}" x2="${cutX.toFixed(1)}" y2="${mt + plotH}" stroke="#f59e0b" stroke-width="2.5" />
      <rect x="${(cutX - 34).toFixed(1)}" y="4" width="68" height="20" rx="5" fill="#f59e0b" />
      <text x="${cutX.toFixed(1)}" y="17.5" text-anchor="middle" fill="#0b0f17" font-size="11" font-weight="800" font-family="Consolas, monospace">⇄ ${cutoff.toFixed(1)}</text>
    </g>
  `;

  svg._scoreOfX = scoreOfX;

  const tooltip = $("psChartTooltip");
  const drvMap = new Map(drivers.map((d) => [d.driver_key, d]));
  svg.querySelectorAll(".ps-drv-node").forEach((node) => {
    const d = drvMap.get(node.dataset.driverKey);
    if (!d) return;
    node.addEventListener("mouseenter", (e) => {
      tooltip.innerHTML = `
        <div style="display:flex;justify-content:space-between;gap:12px;margin-bottom:4px;">
          <strong>#${d.rank} ${escapeHtml(d.driver_name)}</strong>
          <span style="color:${d.assigned_class === "GTD Pro" ? "#f87171" : "#34d399"};font-weight:700;">${d.assigned_class}</span>
        </div>
        <div style="font-family:Consolas,monospace;font-size:12px;margin-bottom:4px;">
          Ballpark: <strong>${d.final_score.toFixed(2)}</strong> (${d.delta_to_cutoff >= 0 ? "+" : ""}${d.delta_to_cutoff.toFixed(2)} vs Benchmark)
        </div>
        <div style="color:#93a4be;font-size:11px;">
          Pace: ${d.pace_score !== null ? d.pace_score.toFixed(1) : "--"} (${formatLapTime(d.best_lap_time)}) · iR: ${d.irating_score !== null ? d.irating_score.toFixed(1) : "--"} (${d.latest_irating ?? "--"})
        </div>
      `;
      tooltip.classList.remove("hidden");
      positionTooltip(e, wrap, tooltip);
    });
    node.addEventListener("mousemove", (e) => positionTooltip(e, wrap, tooltip));
    node.addEventListener("mouseleave", () => tooltip.classList.add("hidden"));
  });

  const handle = $("psGoalpostHandle");
  if (handle) {
    handle.addEventListener("mousedown", (e) => {
      e.preventDefault();
      state.draggingPsGoalpost = true;
      state.preseasonConfig.goalpost_mode = "manual";
      syncPreseasonControls(state.preseasonConfig);
    });
  }
}

function renderPreseasonTrendChart(ev) {
  const svg = $("psTrendChartSvg");
  const wrap = $("psTrendChartWrap");
  const width = Math.max(wrap.clientWidth || 280, 220);
  const height = Math.max(wrap.clientHeight || 225, 180);
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);

  const hist = ev.goalpost_history || [];
  if (!hist.length) {
    svg.innerHTML = `<text x="${width / 2}" y="${height / 2}" text-anchor="middle" fill="#647692" font-size="12">No test sessions yet</text>`;
    return;
  }

  const ml = 34;
  const mr = 18;
  const mt = 24;
  const mb = 30;
  const plotW = width - ml - mr;
  const plotH = height - mt - mb;

  const vals = hist.flatMap((h) => [h.cutoff, h.mean]);
  const yMin = Math.max(50, Math.floor(Math.min(...vals) - 4));
  const yMax = Math.min(100, Math.ceil(Math.max(...vals) + 4));
  const ySpan = Math.max(yMax - yMin, 8);

  const xOf = (idx) =>
    hist.length === 1 ? ml + plotW / 2 : ml + (idx / (hist.length - 1)) * plotW;
  const yOf = (v) => mt + plotH - ((v - yMin) / ySpan) * plotH;

  let gridHtml = "";
  for (let i = 0; i <= 4; i++) {
    const v = yMin + (ySpan * i) / 4;
    const gy = yOf(v);
    gridHtml += `
      <line x1="${ml}" y1="${gy.toFixed(1)}" x2="${ml + plotW}" y2="${gy.toFixed(1)}" stroke="#1f2b40" stroke-dasharray="3 3" />
      <text x="${ml - 6}" y="${(gy + 3.5).toFixed(1)}" text-anchor="end" fill="#647692" font-size="10" font-family="Consolas, monospace">${v.toFixed(0)}</text>`;
  }

  const gpPts = hist.map((h, i) => `${xOf(i).toFixed(1)},${yOf(h.cutoff).toFixed(1)}`).join(" ");
  const meanPts = hist.map((h, i) => `${xOf(i).toFixed(1)},${yOf(h.mean).toFixed(1)}`).join(" ");

  const dotsHtml = hist
    .map((h, i) => {
      const cx = xOf(i);
      const cyGp = yOf(h.cutoff);
      const cyMean = yOf(h.mean);
      return `
        <circle cx="${cx.toFixed(1)}" cy="${cyMean.toFixed(1)}" r="3" fill="#94a3b8" />
        <circle cx="${cx.toFixed(1)}" cy="${cyGp.toFixed(1)}" r="4.5" fill="#f59e0b" stroke="#0b0f17" stroke-width="1.5" />
        <text x="${cx.toFixed(1)}" y="${(cyGp - 9).toFixed(1)}" text-anchor="middle" fill="#fbbf24" font-size="10" font-weight="700" font-family="Consolas, monospace">${h.cutoff.toFixed(1)}</text>
        <text x="${cx.toFixed(1)}" y="${height - 10}" text-anchor="middle" fill="#93a4be" font-size="10.5">T${h.round_number}</text>`;
    })
    .join("");

  svg.innerHTML = `
    ${gridHtml}
    ${hist.length > 1 ? `<polyline fill="none" stroke="#94a3b8" stroke-width="1.6" stroke-dasharray="4 3" points="${meanPts}" />` : ""}
    ${hist.length > 1 ? `<polyline fill="none" stroke="#f59e0b" stroke-width="2.4" points="${gpPts}" />` : ""}
    ${dotsHtml}
    <g font-size="10" fill="#93a4be">
      <line x1="${ml}" y1="10" x2="${ml + 14}" y2="10" stroke="#f59e0b" stroke-width="2.4" />
      <text x="${ml + 18}" y="13">Benchmark</text>
      <line x1="${ml + 78}" y1="10" x2="${ml + 92}" y2="10" stroke="#94a3b8" stroke-width="1.6" stroke-dasharray="4 3" />
      <text x="${ml + 96}" y="13">Mean</text>
    </g>
  `;
}

function renderPreseasonTable(ev) {
  const drivers = ev.drivers || [];
  const hasDrivers = drivers.length > 0;
  $("psEmptyState").classList.toggle("hidden", hasDrivers);
  $("psTableWrap").classList.toggle("hidden", !hasDrivers);
  if (!hasDrivers) return;

  const q = state.psSearch.trim().toLowerCase();
  const filtered = drivers.filter((d) => {
    if (state.psFilter === "pro" && d.assigned_class !== "GTD Pro") return false;
    if (state.psFilter === "gtd" && d.assigned_class !== "GTD") return false;
    if (state.psFilter === "bubble" && !d.on_bubble) return false;
    if (q) {
      const hay = `${d.driver_name} ${d.car_name} ${d.cust_id || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sf = state.psSortField;
  const dir = state.psSortAsc ? 1 : -1;
  filtered.sort((a, b) => {
    const va = a[sf];
    const vb = b[sf];
    if (typeof va === "string" || typeof vb === "string") {
      return String(va || "zzz").localeCompare(String(vb || "zzz")) * dir;
    }
    const na = va === null || va === undefined ? -9999 : Number(va);
    const nb = vb === null || vb === undefined ? -9999 : Number(vb);
    return (na - nb) * dir;
  });

  const tbody = $("psTbody");
  tbody.innerHTML = filtered
    .map((d) => {
      const isPro = d.assigned_class === "GTD Pro";
      const barColor = isPro ? "#ef4444" : "#10b981";
      const deltaCls = d.on_bubble ? "delta-bubble" : d.delta_to_cutoff >= 0 ? "delta-pos" : "delta-neg";
      const pDef = d.avg_pace_deficit_pct !== null ? `+${d.avg_pace_deficit_pct.toFixed(2)}%` : "No Lap";
      return `
        <tr class="${d.on_bubble ? "row-bubble" : ""}">
          <td class="num" style="color:var(--text-muted);">${d.rank}</td>
          <td>
            <div class="driver-cell-name">
              <span>${escapeHtml(d.driver_name)}</span>
              ${d.is_locked ? `<span class="badge badge-lock" title="Class manually locked by steward">🔒</span>` : ""}
              ${d.provisional ? `<span class="badge badge-prov">PROV</span>` : ""}
            </div>
            <div class="driver-cell-sub">
              ${escapeHtml(d.car_name || "GT3")}${d.latest_irating ? ` · ${d.latest_irating} iR` : ""}${d.best_lap_time ? ` · Best ${formatLapTime(d.best_lap_time)}` : ""}
            </div>
          </td>
          <td>
            ${
              d.current_league_class
                ? `<span class="class-badge ${d.current_league_class === "GTD Pro" ? "class-pro" : "class-gtd"}">${escapeHtml(d.current_league_class)}</span>`
                : `<span class="class-badge class-unassigned">Unassigned</span>`
            }
          </td>
          <td><span class="class-badge ${isPro ? "class-pro" : "class-gtd"}">${d.assigned_class}</span></td>
          <td class="num">
            <div class="score-cell">
              <span class="score-main">${d.final_score.toFixed(2)}</span>
              <div class="mini-bar"><span style="width:${Math.max(8, Math.min(100, ((d.final_score - 50) / 50) * 90 + 10)).toFixed(1)}%;background:${barColor};"></span></div>
            </div>
          </td>
          <td class="num ${deltaCls}">
            ${d.delta_to_cutoff >= 0 ? "+" : ""}${d.delta_to_cutoff.toFixed(2)}
            ${d.on_bubble ? `<div class="score-sub" style="color:#fbbf24;">BUBBLE</div>` : ""}
          </td>
          <td class="num">
            <div>${d.pace_score !== null ? d.pace_score.toFixed(1) : "--"}</div>
            <div class="score-sub">${pDef} · ${formatLapTime(d.best_lap_time)}</div>
          </td>
          <td class="num">
            <div>${d.irating_score !== null ? d.irating_score.toFixed(1) : "--"}</div>
            <div class="score-sub">${d.latest_irating ? `${d.latest_irating} iR` : "No iR"}</div>
          </td>
          <td class="num">
            <div>${d.sessions_count}</div>
            <div class="score-sub">${d.total_laps} laps</div>
          </td>
          <td>
            <button class="btn btn-ghost btn-xs btn-ps-inactive" data-driver-key="${escapeHtml(d.driver_key)}" title="Mark driver inactive and exclude from distribution">Set Inactive</button>
          </td>
        </tr>`;
    })
    .join("");

  tbody.querySelectorAll(".btn-ps-inactive").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const data = await api().set_driver_active(
        state.activeSeason,
        btn.dataset.driverKey,
        false
      );
      applyFullState(data);
    });
  });
}

function renderPreseasonSessionsTab() {
  const list = $("psSessionsList");
  if (!state.preseasonSessions.length) {
    list.innerHTML = `<div class="empty-state" style="padding:28px;"><p>No pre-season testing sessions imported in this season yet.</p></div>`;
    return;
  }

  const scoredMap = new Map(
    ((state.preseasonEvaluation && state.preseasonEvaluation.sessions_scored) || []).map((s) => [s.session_id, s])
  );

  list.innerHTML = state.preseasonSessions
    .map((s) => {
      const sc = scoredMap.get(s.id);
      return `
        <div class="session-card ${s.included ? "" : "excluded"}">
          <input type="checkbox" class="ps-sess-toggle" data-id="${s.id}" ${s.included ? "checked" : ""} title="Include test session in calculation" style="width:16px;height:16px;cursor:pointer;" />
          <div>
            <div class="session-title">
              <span class="badge badge-amber">T${s.round_number}</span>
              <span>${escapeHtml(s.event_name)}</span>
              <span class="badge badge-prov">${s.source_format.toUpperCase()}</span>
            </div>
            <div class="session-meta">
              <span>${escapeHtml(s.track_name || "Unknown Track")}</span>
              <span>${escapeHtml(s.event_date || "No date")}</span>
              <span><strong>${s.entry_count}</strong> drivers</span>
              ${sc && sc.best_ref_time ? `<span>Fastest Ref: <strong>${formatLapTime(sc.best_ref_time)}</strong></span>` : ""}
              ${sc && sc.avg_ref_time ? `<span>Avg Lap Ref: <strong>${formatLapTime(sc.avg_ref_time)}</strong></span>` : ""}
            </div>
          </div>
          <div class="session-actions">
            <button class="btn btn-secondary btn-xs btn-ps-edit-sess" data-id="${s.id}">Edit Entries</button>
            <button class="btn btn-danger btn-xs btn-ps-del-sess" data-id="${s.id}">Delete</button>
          </div>
        </div>`;
    })
    .join("");

  list.querySelectorAll(".ps-sess-toggle").forEach((cb) => {
    cb.addEventListener("change", async () => {
      const data = await api().update_session(state.activeSeason, Number(cb.dataset.id), {
        included: cb.checked,
      });
      applyFullState(data);
    });
  });

  list.querySelectorAll(".btn-ps-edit-sess").forEach((btn) => {
    btn.addEventListener("click", () => openSessionEditor(Number(btn.dataset.id)));
  });

  list.querySelectorAll(".btn-ps-del-sess").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!confirm("Delete this pre-season testing session?")) return;
      const data = await api().delete_session(state.activeSeason, Number(btn.dataset.id));
      applyFullState(data);
      showToast("Testing session deleted.");
    });
  });
}

// ── Import Preview Modal ─────────────────────────────────────────────────────

async function triggerFileImport(forcedType = null) {
  const stype = forcedType || (state.workspace === "preseason" ? "preseason" : "race");
  try {
    const res = await api().pick_and_preview_file(state.activeSeason, stype, state.activeClass);
    if (!res || res.cancelled) return;
    showImportPreviewModal(res);
  } catch (err) {
    showToast(`Import failed: ${err}`, "error");
  }
}

function showImportPreviewModal(res) {
  state.importPreview = res;
  const p = res.preview;
  const defaultPreseason = res.session_type === "preseason" || state.workspace === "preseason";

  $("importFilename").textContent = `${res.filename} · Detected ${p.source_format.toUpperCase()} (${p.entry_count} rows)`;

  // Action mode
  const modeSel = $("importModeSelect");
  if (defaultPreseason) {
    modeSel.value = "preseason";
  } else if (p.is_qualifying_only && state.sessions.length) {
    modeSel.value = "merge";
  } else {
    modeSel.value = "new";
  }

  // Warnings (suppress missing-quali warning when importing Pre-Season Testing)
  const warnBox = $("importWarnings");
  const visibleWarnings = (p.warnings || []).filter(
    (w) => !(modeSel.value === "preseason" && w.toLowerCase().includes("qualifying"))
  );
  if (visibleWarnings.length) {
    warnBox.innerHTML = visibleWarnings.map((w) => `<div>⚠ ${escapeHtml(w)}</div>`).join("");
    warnBox.classList.remove("hidden");
  } else {
    warnBox.classList.add("hidden");
  }

  // Merge targets
  const mergeSel = $("importMergeTarget");
  mergeSel.innerHTML = state.sessions.length
    ? state.sessions
        .map((s) => `<option value="${s.id}">R${s.round_number} — ${escapeHtml(sessionTrackLabel(s))}</option>`)
        .join("")
    : `<option value="">No existing sessions</option>`;

  toggleImportModeFields();

  // Car classes & automatic IMSA class routing
  const clsSel = $("importClassFilter");
  const classes = p.available_classes || [];
  const imsaCounts = p.detected_imsa_classes || {};
  const imsaEntries = Object.entries(imsaCounts).filter(([, cnt]) => cnt > 0);

  const clsOpts = [];
  if (imsaEntries.length > 1) {
    const summary = imsaEntries.map(([k, v]) => `${v} ${k}`).join(" · ");
    clsOpts.push(`<option value="__auto_imsa__">Auto-Classify All IMSA Classes (${summary})</option>`);
    imsaEntries.forEach(([k, v]) => {
      clsOpts.push(`<option value="__imsa_${k}__">${k} Drivers Only (${v})</option>`);
    });
  } else if (imsaEntries.length === 1) {
    const [k, v] = imsaEntries[0];
    clsOpts.push(`<option value="__auto_imsa__">Auto-Classify → ${k} (${v} drivers)</option>`);
  }
  clsOpts.push(`<option value="__all__">Keep All Together in ${state.activeClass} (${p.entry_count} drivers)</option>`);
  classes.forEach((c) => {
    clsOpts.push(`<option value="${escapeHtml(c)}">Filter Raw Class: ${escapeHtml(c)}</option>`);
  });
  clsSel.innerHTML = clsOpts.join("");
  if (modeSel.value === "preseason" && imsaCounts.GT3 > 0 && imsaEntries.length > 1) {
    clsSel.value = "__imsa_GT3__";
  } else if (modeSel.value !== "preseason" && imsaEntries.length >= 1) {
    clsSel.value = "__auto_imsa__";
  }

  $("importRoundNum").value = res.suggested_round || 1;
  $("importEventName").value = p.event_name || "";
  $("importTrackName").value = p.track_name || "";
  $("importEventDate").value = p.event_date || "";

  renderImportPreviewTable(p);
  openModal("importModal");
}

function toggleImportModeFields() {
  const mode = $("importModeSelect").value;
  const isMerge = mode === "merge";
  $("importMergeTargetWrap").style.display = isMerge ? "" : "none";
  $("importNewSessionFields").style.display = isMerge ? "none" : "";
  if (state.importPreview && !isMerge) {
    $("importRoundNum").value =
      mode === "preseason"
        ? state.importPreview.suggested_preseason_round || 1
        : state.importPreview.suggested_race_round || 1;
  }
}

function renderImportPreviewTable(p) {
  $("importPreviewSummary").textContent = `Showing ${Math.min(p.entries.length, 30)} of ${p.entries.length} parsed driver entries:`;
  $("importPreviewTbody").innerHTML = p.entries
    .slice(0, 30)
    .map(
      (e) => `
      <tr>
        <td class="num">${e.finish_pos ?? "--"}</td>
        <td class="num">${e.start_pos ?? "--"}</td>
        <td><strong>${escapeHtml(e.driver_name)}</strong></td>
        <td>${escapeHtml(e.car_class || "--")}</td>
        <td class="num">${formatLapTime(e.qualify_time)}</td>
        <td class="num">${formatLapTime(e.avg_lap_time)}</td>
        <td class="num">${formatLapTime(e.best_lap_time)}</td>
        <td class="num">${e.laps_completed}</td>
        <td class="num">${e.incidents}x</td>
        <td class="num">${e.irating ?? "--"}</td>
      </tr>`
    )
    .join("");
}

// ── Driver Inspector Modal ───────────────────────────────────────────────────

function openDriverInspector(driverKey) {
  const activeEv = getActiveSeasonEval();
  const drivers = (activeEv && activeEv.drivers) || [];
  const d =
    drivers.find((item) => item.driver_key === driverKey) ||
    ((state.evaluation && state.evaluation.drivers) || []).find(
      (item) => item.driver_key === driverKey
    );
  if (!d) return;

  state.activeDriverKey = driverKey;
  $("drvName").textContent = d.driver_name;

  const gt3 = isGt3Class();
  const badge = $("drvClassBadge");
  if (gt3) {
    badge.textContent = d.assigned_class;
    badge.className = `class-badge ${d.assigned_class === "GTD Pro" ? "class-pro" : "class-gtd"}`;
  } else {
    badge.textContent = state.activeClass;
    badge.className = "class-badge class-unassigned";
  }

  const moveBadge = $("drvMoveBadge");
  const prevLbl = d.prev_season_name || "prior season";
  if (gt3 && d.movement === "promoted") {
    moveBadge.textContent = `▲ Promoted vs ${prevLbl}`;
    moveBadge.className = "badge badge-up";
  } else if (gt3 && d.movement === "relegated") {
    moveBadge.textContent = `▼ Relegated vs ${prevLbl}`;
    moveBadge.className = "badge badge-down";
  } else {
    moveBadge.className = "badge hidden";
  }

  const moveNote = $("drvMovementNote");
  if (gt3 && d.movement_reason) {
    moveNote.textContent = `Season-over-Season Comparison: ${d.movement_reason}`;
    moveNote.classList.remove("hidden");
  } else {
    moveNote.classList.add("hidden");
  }

  $("drvMeta").textContent = [
    d.cust_id ? `Cust ID #${d.cust_id}` : null,
    d.car_name || null,
    d.latest_irating ? `${d.latest_irating} iRating` : null,
    gt3 ? `Calculated: ${d.calculated_class}` : `Class: ${state.activeClass}`,
  ]
    .filter(Boolean)
    .join(" · ");

  const topScore = drivers.length ? drivers[0].final_score : d.final_score;
  const gapStr = d.rank === 1 ? "LEADER" : (d.final_score - topScore).toFixed(2);
  $("drvKpis").innerHTML = `
    <div class="driver-kpi"><span>Final Score</span><strong>${d.final_score.toFixed(2)}</strong></div>
    ${
      gt3
        ? `<div class="driver-kpi"><span>vs Benchmark</span><strong style="color:${d.delta_to_cutoff >= 0 ? "#f87171" : "#34d399"}">${d.delta_to_cutoff >= 0 ? "+" : ""}${d.delta_to_cutoff.toFixed(2)}</strong></div>`
        : `<div class="driver-kpi"><span>Gap to #1</span><strong style="color:#fbbf24">${gapStr}</strong></div>`
    }
    <div class="driver-kpi"><span>Quali Score</span><strong style="color:var(--quali)">${d.quali_score !== null ? d.quali_score.toFixed(1) : "--"}</strong></div>
    <div class="driver-kpi"><span>Finish Score</span><strong style="color:var(--finish)">${d.finishing_score.toFixed(1)}</strong></div>
    <div class="driver-kpi"><span>Racecraft</span><strong style="color:var(--racecraft)">${d.racecraft_score.toFixed(1)}</strong></div>
    <div class="driver-kpi"><span>iRating Score</span><strong style="color:var(--irating)">${d.irating_score !== null && d.irating_score !== undefined ? d.irating_score.toFixed(1) : "--"}</strong></div>
  `;

  $("drvActiveStatus").value = "active";
  $("drvCurrentLeagueClass").value = d.current_league_class || "";
  $("drvLockedClass").value = d.locked_class || "";
  $("drvStewardAdj").value = d.steward_adjustment || 0;
  $("drvStewardNotes").value = d.steward_notes || "";

  $("drvHistoryTbody").innerHTML = d.history
    .map((h) => {
      const deltaStr = h.pos_delta > 0 ? `+${h.pos_delta}` : `${h.pos_delta}`;
      return `
        <tr class="${h.dropped ? "row-dropped" : ""}">
          <td class="num">R${h.round_number}</td>
          <td>
            ${escapeHtml(h.event_name)}
            ${h.dropped ? `<span class="badge badge-prov">DROPPED</span>` : ""}
          </td>
          <td class="num">P${h.start_pos} → P${h.finish_pos} (${deltaStr})</td>
          <td class="num">${formatLapTime(h.qualify_time)} ${h.quali_deficit_pct !== null ? `<small>(+${h.quali_deficit_pct.toFixed(2)}%)</small>` : ""}</td>
          <td class="num">${formatLapTime(h.avg_lap_time)} ${h.race_pace_deficit_pct !== null ? `<small>(+${h.race_pace_deficit_pct.toFixed(2)}%)</small>` : ""}</td>
          <td class="num">${h.incidents}x <small>(${h.inc_per_lap.toFixed(2)})</small></td>
          <td class="num">${h.quali_score !== null ? h.quali_score.toFixed(1) : "--"}</td>
          <td class="num">${h.finishing_score.toFixed(1)}</td>
          <td class="num">${h.racecraft_score.toFixed(1)}</td>
          <td class="num">${h.irating_score !== null && h.irating_score !== undefined ? h.irating_score.toFixed(1) : "--"}</td>
          <td class="num"><strong>${h.race_total_score.toFixed(2)}</strong></td>
        </tr>`;
    })
    .join("");

  openModal("driverModal");
}

// ── Session Entry Editor Modal ───────────────────────────────────────────────

async function openSessionEditor(sessionId) {
  try {
    const sess = await api().get_session_details(sessionId);
    state.activeSessionId = sessionId;
    $("sessModalTitle").textContent = `Round ${sess.round_number}: ${sess.event_name}`;
    $("sessModalSub").textContent = `${sess.track_name || "Track"} · ${sess.event_date || ""} · Edit any field and click Save Row`;

    $("sessEntriesTbody").innerHTML = sess.entries
      .map(
        (e) => `
        <tr data-entry-id="${e.id}">
          <td><strong>${escapeHtml(e.driver_name)}</strong></td>
          <td><input class="inline-input narrow" data-f="start_pos" type="number" value="${e.start_pos ?? ""}" /></td>
          <td><input class="inline-input narrow" data-f="finish_pos" type="number" value="${e.finish_pos ?? ""}" /></td>
          <td><input class="inline-input" data-f="qualify_time" type="text" value="${e.qualify_time ? formatLapTime(e.qualify_time) : ""}" placeholder="1:45.123" /></td>
          <td><input class="inline-input" data-f="avg_lap_time" type="text" value="${e.avg_lap_time ? formatLapTime(e.avg_lap_time) : ""}" placeholder="1:46.890" /></td>
          <td><input class="inline-input narrow" data-f="laps_completed" type="number" value="${e.laps_completed}" /></td>
          <td><input class="inline-input narrow" data-f="incidents" type="number" value="${e.incidents}" /></td>
          <td><input class="inline-input narrow" data-f="irating" type="number" value="${e.irating ?? ""}" placeholder="2500" /></td>
          <td style="white-space:nowrap;">
            <button class="btn btn-primary btn-xs btn-save-entry">Save</button>
            <button class="btn btn-danger btn-xs btn-del-entry">✕</button>
          </td>
        </tr>`
      )
      .join("");

    $("sessEntriesTbody").querySelectorAll(".btn-save-entry").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const row = btn.closest("tr");
        const eid = Number(row.dataset.entryId);
        const updates = {};
        row.querySelectorAll("input[data-f]").forEach((inp) => {
          updates[inp.dataset.f] = inp.value.trim();
        });
        const data = await api().update_entry(state.activeSeason, eid, updates, state.activeClass);
        applyFullState(data);
        showToast("Entry updated & scores recalculated.", "success");
      });
    });

    $("sessEntriesTbody").querySelectorAll(".btn-del-entry").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const row = btn.closest("tr");
        const eid = Number(row.dataset.entryId);
        const data = await api().delete_entry(state.activeSeason, eid, state.activeClass);
        applyFullState(data);
        row.remove();
        showToast("Driver entry removed.");
      });
    });

    openModal("sessionModal");
  } catch (err) {
    showToast(`Failed to load session: ${err}`, "error");
  }
}

// ── Power Ranking PNG Studio ─────────────────────────────────────────────────

function openPowerRankingStudio(mode = null) {
  const targetMode = mode || state.workspace;
  state.prMode = targetMode === "preseason" ? "preseason" : "season";
  const isPre = state.prMode === "preseason";
  const cls = isPre ? "GT3" : state.activeClass;
  const isGt3 = cls === "GT3";

  const sessionsList = isPre ? state.preseasonSessions : state.sessions;
  const evalMap = isPre ? state.preseasonSessionEvaluations : state.sessionEvaluations;
  const curScope = isPre ? state.psScope : state.seasonScope;

  const sel = $("prScopeSelect");
  const opts = [
    `<option value="all">${isPre ? "All Pre-Season Tests (Full Pre-Season)" : "Full Season (All Included Rounds)"}</option>`,
    ...sessionsList
      .filter((s) => evalMap[String(s.id)])
      .map(
        (s) =>
          `<option value="${s.id}">${isPre ? "Test" : "Round"} ${s.round_number} — ${escapeHtml(sessionTrackLabel(s))}</option>`
      ),
  ];
  sel.innerHTML = opts.join("");
  sel.value = curScope;

  $("prLayoutWrap").classList.toggle("hidden", !isGt3);
  $("prTitleInput").value = "";
  $("prTitleInput").placeholder = `Auto (e.g. ${cls} POWER RANKINGS — FULL SEASON)`;

  openModal("powerRankingModal");
  renderPowerRankingPreview();
}

function getPowerRankingRenderOptions() {
  const isPre = state.prMode === "preseason";
  const cls = isPre ? "GT3" : state.activeClass;
  const scopeVal = $("prScopeSelect").value || "all";
  const evalMap = isPre ? state.preseasonSessionEvaluations : state.sessionEvaluations;
  const fullEval = isPre ? state.preseasonEvaluation : state.evaluation;
  const evaluation = scopeVal !== "all" && evalMap[scopeVal] ? evalMap[scopeVal] : fullEval;

  let scopeTitle = isPre ? "PRE-SEASON OVERALL" : "FULL SEASON";
  let scopeSub = isPre
    ? `${evaluation.summary.sessions_included} Testing Session(s)`
    : `${evaluation.summary.sessions_included} Included Round(s)`;
  let fileSlug = isPre ? "PreSeason_Overall" : `${cls}_Full_Season`;

  let prevEvaluation = null;
  if (scopeVal !== "all" && evalMap[scopeVal]) {
    const sm = evalMap[scopeVal].session_meta;
    const prefix = isPre ? "TEST" : "ROUND";
    const trackLbl = sessionTrackLabel(sm);
    scopeTitle = `${prefix} ${sm.round_number} · ${trackLbl}`;
    scopeSub = [sm.event_date].filter(Boolean).join(" · ");
    fileSlug = `${cls}_${isPre ? "Test" : "Round"}${sm.round_number}_${trackLbl}`;

    // Locate the immediately preceding round/test for week-to-week movement arrows
    const sessList = (isPre ? state.preseasonSessions : state.sessions)
      .filter((s) => evalMap[String(s.id)])
      .sort((a, b) => (a.round_number - b.round_number) || (a.id - b.id));
    const idx = sessList.findIndex((s) => String(s.id) === String(scopeVal));
    if (idx > 0) {
      prevEvaluation = evalMap[String(sessList[idx - 1].id)] || null;
    }
  }

  const theme = $("prThemeSelect").value || "eor_imsa";
  $("prColorWrap").classList.toggle("hidden", theme !== "eor_imsa");

  return {
    evaluation,
    seasonEvaluation: fullEval,
    prevEvaluation,
    seriesClass: cls,
    seasonName: state.activeSeason,
    scopeTitle,
    scopeSub,
    mode: state.prMode,
    theme,
    colorMode: $("prColorSelect").value || "manufacturer",
    layout: cls === "GT3" ? $("prLayoutSelect").value : "ladder",
    showSubScores: $("prShowSubScores").checked,
    showManufacturerLogos: $("prShowLogos").checked,
    customTitle: $("prTitleInput").value.trim(),
    isSingleRace: scopeVal !== "all",
    fileSlug,
  };
}

function renderPowerRankingPreview() {
  const opts = getPowerRankingRenderOptions();
  if (!opts.evaluation || !window.EORPowerRanking) return;
  window.EORPowerRanking.renderPowerRankingCanvas($("prCanvas"), opts);
}

// ── Event Binding ────────────────────────────────────────────────────────────

function bindEvents() {
  // Close modals
  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
  });
  document.querySelectorAll(".modal").forEach((m) => {
    m.addEventListener("click", (e) => {
      if (e.target === m) m.classList.add("hidden");
    });
  });

  // Season selector & creation
  $("seasonSelect").addEventListener("change", async (e) => {
    const data = await api().get_state(e.target.value, state.activeClass);
    applyFullState(data);
  });

  $("btnNewSeason").addEventListener("click", () => {
    openPromptModal("Create New Season", "Season Name", `Season ${state.seasons.length + 1}`, async (val) => {
      const data = await api().create_season(val, state.activeClass);
      applyFullState(data);
      showToast(`Created season '${val}'.`, "success");
    });
  });

  $("btnRenameSeason").addEventListener("click", () => {
    openPromptModal("Rename Season", "New Season Name", state.activeSeason, async (val) => {
      if (val === state.activeSeason) return;
      const data = await api().rename_season(state.activeSeason, val, state.activeClass);
      applyFullState(data);
    });
  });

  $("btnDeleteSeason").addEventListener("click", async () => {
    const target = state.activeSeason;
    const totRaces = Object.values(state.classCounts || {}).reduce((a, b) => a + b, 0);
    const psCnt = state.preseasonSessions.length;
    const msg =
      `Delete season "${target}"?\n\n` +
      `This will permanently remove ${totRaces} race round(s) across GT3/LMP2/GTP and ${psCnt} pre-season test session(s) in this season. ` +
      `(Your League Roster driver list will remain intact.)`;
    if (!confirm(msg)) return;
    try {
      const data = await api().delete_season(target, state.activeClass);
      applyFullState(data);
    } catch (err) {
      showToast(`Failed to delete season: ${err}`, "error");
    }
  });

  // Top-level class & workspace switcher (GT3 / LMP2 / GTP / Pre-Season)
  document.querySelectorAll("#workspaceModeSwitch .mode-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });

  // Import triggers
  $("btnImportFile").addEventListener("click", () => {
    if (state.workspace === "awards") {
      triggerBatchSeasonUpload();
    } else {
      triggerFileImport();
    }
  });
  $("btnEmptyImport").addEventListener("click", () => triggerFileImport("race"));
  $("btnSessionsImport").addEventListener("click", () => triggerFileImport("race"));
  $("btnPsEmptyImport").addEventListener("click", () => triggerFileImport("preseason"));
  $("btnPsSessionsImport").addEventListener("click", () => triggerFileImport("preseason"));

  // Post-Season Awards event bindings
  document.querySelectorAll("#awardsClassButtons .award-cls-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.awardsClass = btn.dataset.awardClass;
      refreshAwards();
    });
  });

  let awardsSliderTimer = null;
  $("awardsMinRacesSlider").addEventListener("input", (e) => {
    const val = Number(e.target.value) || 1;
    state.awardsMinRaces = val;
    $("awardsMinRacesVal").textContent = String(val);
    const tot = (state.awardsData && state.awardsData.total_races) || val;
    $("awardsMinRacesBadge").textContent = `${val} / ${tot}`;
    clearTimeout(awardsSliderTimer);
    awardsSliderTimer = setTimeout(() => refreshAwards(), 60);
  });

  $("btnAwardsMin1").addEventListener("click", () => {
    state.awardsMinRaces = 1;
    refreshAwards();
  });
  $("btnAwardsMinHalf").addEventListener("click", () => {
    const tot = (state.awardsData && state.awardsData.total_races) || 1;
    state.awardsMinRaces = Math.max(1, Math.ceil(tot / 2));
    refreshAwards();
  });
  $("btnAwardsMinAll").addEventListener("click", () => {
    const tot = (state.awardsData && state.awardsData.total_races) || 1;
    state.awardsMinRaces = Math.max(1, tot);
    refreshAwards();
  });

  $("awardsRespectInactive").addEventListener("change", (e) => {
    state.awardsRespectInactive = e.target.checked;
    refreshAwards();
  });

  $("btnAwardsBatchUpload").addEventListener("click", triggerBatchSeasonUpload);
  $("btnAwardsStageUpload").addEventListener("click", triggerBatchSeasonUpload);
  $("btnAwardsEmptyBatch").addEventListener("click", triggerBatchSeasonUpload);
  $("btnAwardsOpenOverride").addEventListener("click", () => openAwardsOverrideModal());
  $("btnAwardsOpenPng").addEventListener("click", openAwardsGraphicStudio);

  // Awards-Only Result Override modal controls (auto-save on every move / edit)
  $("awOverrideSessionSelect").addEventListener("change", (e) => {
    loadAwardsOverrideSession(Number(e.target.value));
  });

  $("awOverrideNote").addEventListener("input", () => {
    clearTimeout(awOverrideNoteTimer);
    awOverrideNoteTimer = setTimeout(() => autoSaveAwardsOverride(), 260);
  });
  $("awOverrideNote").addEventListener("change", () => autoSaveAwardsOverride());

  $("btnAwOverrideResetOfficial").addEventListener("click", () => {
    state.awardsOverrideEntries.sort(
      (a, b) => a.official_finish_pos - b.official_finish_pos
    );
    $("awOverrideNote").value = "";
    renderAwardsOverrideList();
    autoSaveAwardsOverride();
  });
  $("btnAwardsStagePng").addEventListener("click", openAwardsGraphicStudio);
  $("btnAwardsManualPng").addEventListener("click", openAwardsGraphicStudio);
  $("btnAwardsExportDiscord").addEventListener("click", () => exportAwardsReport("discord"));
  $("btnAwardsStageDiscord").addEventListener("click", () => exportAwardsReport("discord"));
  $("btnAwardsExportCsv").addEventListener("click", () => exportAwardsReport("csv"));

  // Manual Championship Podium & Special Award controls (auto-save to SQLite)
  [
    "awManualFirst",
    "awManualSecond",
    "awManualThird",
    "awManualRookie",
    "awManualBestOfRest",
  ].forEach((id) => {
    $(id).addEventListener("change", () => saveManualAwardsNow(true));
  });
  $("awManualTeam").addEventListener("input", scheduleManualAwardsSave);
  $("awManualTeam").addEventListener("change", () => saveManualAwardsNow(true));

  $("btnAwardsManualClear").addEventListener("click", async () => {
    $("awManualFirst").value = "";
    $("awManualSecond").value = "";
    $("awManualThird").value = "";
    $("awManualTeam").value = "";
    $("awManualRookie").value = "";
    $("awManualBestOfRest").value = "";
    await saveManualAwardsNow(false);
  });

  // Awards PNG Studio controls
  [
    "awPngThemeSelect",
    "awPngColorSelect",
    "awPngIncludeStats",
    "awPngShowSub",
    "awPngShowLogos",
  ].forEach((id) => {
    $(id).addEventListener("change", renderAwardsGraphicPreview);
  });
  $("awPngTitleInput").addEventListener("input", renderAwardsGraphicPreview);

  $("btnSaveAwPng").addEventListener("click", async () => {
    if (!state.awardsData) return;
    const safeName = `EOR_${state.awardsData.award_class}_PostSeason_Awards_${state.activeSeason}`
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .replace(/_+/g, "_");
    const dataUrl = $("awPrCanvas").toDataURL("image/png");
    try {
      const res = await api().save_png_base64(`${safeName}.png`, dataUrl);
      if (res && res.ok && res.path) {
        showToast(`Saved Post-Season Awards PNG to ${res.path}`, "success");
      }
    } catch (err) {
      showToast(`Failed to save Awards PNG: ${err}`, "error");
    }
  });

  $("btnCopyAwPng").addEventListener("click", async () => {
    try {
      const blob = await new Promise((resolve) => $("awPrCanvas").toBlob(resolve, "image/png"));
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      showToast("Awards graphic copied! Paste directly into Discord with Ctrl+V.", "success");
    } catch (err) {
      showToast("Clipboard image copy unavailable — use Save Awards Graphic (.png) instead.", "error");
    }
  });

  document.querySelectorAll("#awardsDetailTabs .awards-tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.awardsTab = btn.dataset.awardsTab;
      if (state.awardsData) {
        renderAwardsCards(state.awardsData.awards || []);
        renderAwardsDetailTable(state.awardsData);
      }
    });
  });

  $("awardsDriverSearch").addEventListener("input", (e) => {
    state.awardsSearch = e.target.value;
    if (state.awardsData) renderAwardsDetailTable(state.awardsData);
  });

  document.querySelectorAll("#awardsFilterChips .chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      document.querySelectorAll("#awardsFilterChips .chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      state.awardsFilter = chip.dataset.filter;
      if (state.awardsData) renderAwardsDetailTable(state.awardsData);
    });
  });

  // Sample loaders
  const loadSampleSeason = async () => {
    try {
      const data = await api().load_sample_season("EOR Demo Season");
      applyFullState(data);
    } catch (err) {
      showToast(`Failed to load sample season: ${err}`, "error");
    }
  };
  const loadSamplePreseason = async () => {
    try {
      const data = await api().load_sample_preseason(state.activeSeason);
      applyFullState(data);
    } catch (err) {
      showToast(`Failed to load sample pre-season test: ${err}`, "error");
    }
  };
  $("btnLoadSample").addEventListener("click", async () => {
    if (state.workspace === "preseason") {
      await loadSamplePreseason();
    } else if (state.workspace === "awards") {
      await loadSampleSeason();
      state.awardsClass = "GT3";
      await refreshAwards();
    } else {
      await loadSampleSeason();
    }
  });
  $("btnEmptySample").addEventListener("click", loadSampleSeason);
  $("btnPsEmptySample").addEventListener("click", loadSamplePreseason);
  $("btnAwardsEmptyDemo").addEventListener("click", async () => {
    await loadSampleSeason();
    state.awardsClass = "GT3";
    await refreshAwards();
  });

  // Import modal controls
  $("importModeSelect").addEventListener("change", toggleImportModeFields);
  $("importClassFilter").addEventListener("change", async (e) => {
    if (!state.importPreview) return;
    const stype = $("importModeSelect").value === "preseason" ? "preseason" : "race";
    const res = await api().refilter_preview(
      state.activeSeason,
      state.importPreview.file_path,
      e.target.value,
      stype,
      state.activeClass
    );
    state.importPreview = res;
    renderImportPreviewTable(res.preview);
  });

  $("btnConfirmImport").addEventListener("click", async () => {
    if (!state.importPreview) return;
    const mode = $("importModeSelect").value;
    const isMerge = mode === "merge";
    const payload = {
      file_path: state.importPreview.file_path,
      car_class_filter: $("importClassFilter").value,
      session_type: mode === "preseason" ? "preseason" : "race",
      series_class: state.activeClass,
      merge_quali_session_id: isMerge ? Number($("importMergeTarget").value) : null,
      round_number: Number($("importRoundNum").value) || 1,
      event_name: $("importEventName").value.trim(),
      track_name: $("importTrackName").value.trim(),
      event_date: $("importEventDate").value.trim(),
    };
    try {
      const data = await api().commit_import(state.activeSeason, payload);
      closeModal("importModal");
      applyFullState(data);
    } catch (err) {
      showToast(`Import error: ${err}`, "error");
    }
  });

  // Sliding iRating ON/OFF toggles (remembers prior non-zero iRating weight)
  $("toggleIncludeIrating").addEventListener("change", async (e) => {
    const enabled = e.target.checked;
    if (enabled) {
      let restored = 10;
      try {
        const saved = Number(localStorage.getItem("eor_last_irating_weight"));
        if (saved > 0) restored = saved;
      } catch (_) {}
      $("weight_irating").value = restored;
    } else {
      const cur = Number($("weight_irating").value);
      if (cur > 0) {
        try { localStorage.setItem("eor_last_irating_weight", String(Math.round(cur))); } catch (_) {}
      }
      $("weight_irating").value = 0;
    }
    await commitConfigSave();
  });

  $("togglePsIncludeIrating").addEventListener("change", async (e) => {
    const enabled = e.target.checked;
    if (enabled) {
      let restored = 30;
      try {
        const saved = Number(localStorage.getItem("eor_last_ps_irating_weight"));
        if (saved > 0) restored = saved;
      } catch (_) {}
      $("ps_weight_irating").value = restored;
    } else {
      const cur = Number($("ps_weight_irating").value);
      if (cur > 0) {
        try { localStorage.setItem("eor_last_ps_irating_weight", String(Math.round(cur))); } catch (_) {}
      }
      $("ps_weight_irating").value = 0;
    }
    await commitPreseasonSave();
  });

  // Scope selectors (Full Season vs Singular Race / Test)
  $("seasonScopeSelect").addEventListener("change", (e) => {
    state.seasonScope = e.target.value;
    renderScopeSelectors();
    renderEvaluation(getActiveSeasonEval());
  });

  $("psScopeSelect").addEventListener("change", (e) => {
    state.psScope = e.target.value;
    renderScopeSelectors();
    renderPreseasonEvaluation(getActivePreseasonEval());
  });

  // Power Ranking PNG Studio triggers & live controls
  $("btnOpenPowerRanking").addEventListener("click", () => openPowerRankingStudio("season"));
  $("btnOpenPsPowerRanking").addEventListener("click", () => openPowerRankingStudio("preseason"));
  $("prScopeSelect").addEventListener("change", renderPowerRankingPreview);
  $("prThemeSelect").addEventListener("change", renderPowerRankingPreview);
  $("prLayoutSelect").addEventListener("change", renderPowerRankingPreview);
  $("prColorSelect").addEventListener("change", renderPowerRankingPreview);
  $("prShowSubScores").addEventListener("change", renderPowerRankingPreview);
  $("prShowLogos").addEventListener("change", renderPowerRankingPreview);
  $("prTitleInput").addEventListener("input", renderPowerRankingPreview);

  $("btnSavePrPng").addEventListener("click", async () => {
    const opts = getPowerRankingRenderOptions();
    const safeName = `EOR_Power_Rankings_${state.activeSeason}_${opts.fileSlug}`
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .replace(/_+/g, "_");
    const dataUrl = $("prCanvas").toDataURL("image/png");
    try {
      const res = await api().save_png_base64(`${safeName}.png`, dataUrl);
      if (res && res.ok && res.path) {
        showToast(`Saved Power Ranking PNG to ${res.path}`, "success");
      }
    } catch (err) {
      showToast(`Failed to save PNG: ${err}`, "error");
    }
  });

  $("btnCopyPrPng").addEventListener("click", async () => {
    try {
      const blob = await new Promise((resolve) => $("prCanvas").toBlob(resolve, "image/png"));
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      showToast("Power Ranking image copied! Paste directly into Discord with Ctrl+V.", "success");
    } catch (err) {
      showToast("Clipboard image copy unavailable — use Save Power Ranking (.png) instead.", "error");
    }
  });

  // Export menu
  $("btnExportMenu").addEventListener("click", (e) => {
    e.stopPropagation();
    $("exportDropdown").classList.toggle("hidden");
  });
  document.addEventListener("click", () => $("exportDropdown").classList.add("hidden"));

  document.querySelectorAll("#exportDropdown button").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const fmt = btn.dataset.export;
      if (state.workspace === "awards" && fmt === "png") {
        openAwardsGraphicStudio();
        return;
      }
      if (state.workspace === "awards" && (fmt === "discord" || fmt === "csv")) {
        exportAwardsReport(fmt);
        return;
      }
      if (fmt === "png") {
        openPowerRankingStudio(state.workspace === "preseason" ? "preseason" : "season");
        return;
      }
      const activeScope = state.workspace === "preseason" ? state.psScope : state.seasonScope;
      const sessionId = activeScope !== "all" ? Number(activeScope) : null;
      try {
        const res = await api().export_standings(
          state.activeSeason,
          fmt,
          state.workspace === "preseason" ? "preseason" : "season",
          sessionId,
          state.activeClass
        );
        if (fmt === "discord" && res.ok) {
          $("discordModal").querySelector(".modal-header h2").textContent = "Discord Roster Announcement";
          $("discordTextarea").value = res.text;
          openModal("discordModal");
        } else if (res.ok && res.path) {
          showToast(`Exported to ${res.path}`, "success");
        }
      } catch (err) {
        showToast(`Export error: ${err}`, "error");
      }
    });
  });

  // Pre-Season Testing controls
  $("btnResetPreseasonConfig").addEventListener("click", async () => {
    const data = await api().reset_preseason_config(state.activeSeason);
    applyFullState(data);
    showToast("Reset pre-season testing weights & benchmark to defaults.");
  });

  [
    "ps_weight_pace",
    "ps_weight_irating",
    "ps_pro_percentile_pct",
    "ps_stddev_offset",
    "ps_manual_cutoff",
    "ps_bubble_margin",
    "ps_rolling_window",
  ].forEach((id) => {
    $(id).addEventListener("input", schedulePreseasonPreview);
    $(id).addEventListener("change", commitPreseasonSave);
  });

  [
    "ps_pace_metric",
    "ps_pace_ceiling_pct",
    "ps_pace_reference_mode",
    "ps_irating_mode",
    "ps_irating_floor",
    "ps_irating_ceiling",
    "ps_history_mode",
    "ps_drop_worst_sessions",
    "ps_min_sessions_for_goalpost",
  ].forEach((id) => {
    $(id).addEventListener("change", commitPreseasonSave);
  });

  document.querySelectorAll("#psGoalpostModeButtons .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.preseasonConfig.goalpost_mode = btn.dataset.mode;
      syncPreseasonControls(state.preseasonConfig);
      commitPreseasonSave();
    });
  });

  document.querySelectorAll(".ps-tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".ps-tab-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const target = btn.dataset.psTab;
      $("psTabStandings").classList.toggle("hidden", target !== "standings");
      $("psTabSessions").classList.toggle("hidden", target !== "sessions");
      $("psStandingsControls").classList.toggle("hidden", target !== "standings");
    });
  });

  $("psDriverSearch").addEventListener("input", (e) => {
    state.psSearch = e.target.value;
    renderPreseasonTable(getActivePreseasonEval());
  });

  document.querySelectorAll("#psFilterChips .chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      document.querySelectorAll("#psFilterChips .chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      state.psFilter = chip.dataset.filter;
      renderPreseasonTable(getActivePreseasonEval());
    });
  });

  document.querySelectorAll("#psTable th[data-ps-sort]").forEach((th) => {
    th.addEventListener("click", () => {
      const f = th.dataset.psSort;
      if (state.psSortField === f) {
        state.psSortAsc = !state.psSortAsc;
      } else {
        state.psSortField = f;
        state.psSortAsc = f === "rank" || f === "driver_name" || f === "assigned_class";
      }
      renderPreseasonTable(getActivePreseasonEval());
    });
  });

  $("btnPsSyncUnassigned").addEventListener("click", async () => {
    try {
      const data = await api().sync_roster_from_preseason(state.activeSeason, true);
      applyFullState(data);
    } catch (err) {
      showToast(`Sync failed: ${err}`, "error");
    }
  });

  $("btnPsSyncAll").addEventListener("click", async () => {
    if (!confirm("Overwrite all tested drivers' Current League Placement with these Pre-Season ballpark projections?")) {
      return;
    }
    try {
      const data = await api().sync_roster_from_preseason(state.activeSeason, false);
      applyFullState(data);
    } catch (err) {
      showToast(`Sync failed: ${err}`, "error");
    }
  });

  $("btnCopyDiscord").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText($("discordTextarea").value);
      showToast("Discord roster copied to clipboard!", "success");
    } catch {
      $("discordTextarea").select();
      document.execCommand("copy");
      showToast("Copied to clipboard!", "success");
    }
  });

  // Presets & Reset
  $("presetSelect").addEventListener("change", (e) => {
    const preset = state.presets[e.target.value];
    if (!preset) return;
    state.config = { ...state.config, ...preset };
    syncControlsFromConfig(state.config);
    commitConfigSave();
    showToast(`Applied preset: ${e.target.value}`, "success");
  });

  $("btnSavePreset").addEventListener("click", () => {
    openPromptModal("Save Weight Preset", "Preset Name", "Custom League Weights", async (val) => {
      state.config = readConfigFromControls();
      const data = await api().save_preset(state.activeSeason, val, state.config, state.activeClass);
      applyFullState(data);
      showToast(`Saved preset '${val}'.`, "success");
    });
  });

  $("btnResetConfig").addEventListener("click", async () => {
    const data = await api().reset_config(state.activeSeason, state.activeClass);
    applyFullState(data);
    showToast("Reset scoring weights & benchmark to defaults.");
  });

  // Live range sliders (input -> instant preview, change -> persist to SQLite)
  const rangeIds = [
    "weight_qualifying",
    "weight_finishing",
    "weight_racecraft",
    "weight_irating",
    "subweight_race_pace",
    "subweight_incidents",
    "subweight_pos_delta",
    "subweight_completion",
    "pro_percentile_pct",
    "stddev_offset",
    "manual_cutoff",
    "bubble_margin",
    "rolling_window",
    "recency_decay",
  ];
  rangeIds.forEach((id) => {
    $(id).addEventListener("input", scheduleConfigPreview);
    $(id).addEventListener("change", commitConfigSave);
  });

  // Immediate select/number config controls
  const instantIds = [
    "quali_pace_ceiling_pct",
    "race_pace_ceiling_pct",
    "max_incidents_per_lap",
    "pace_reference_mode",
    "missing_quali_mode",
    "irating_mode",
    "irating_floor",
    "irating_ceiling",
    "history_mode",
    "drop_worst_races",
    "min_races_for_goalpost",
  ];
  instantIds.forEach((id) => {
    $(id).addEventListener("change", commitConfigSave);
  });

  // Goalpost mode segmented buttons
  document.querySelectorAll("#goalpostModeButtons .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.config.goalpost_mode = btn.dataset.mode;
      syncControlsFromConfig(state.config);
      commitConfigSave();
    });
  });

  // Draggable Goalpost mousemove / mouseup on window (Season & Pre-Season)
  window.addEventListener("mousemove", (e) => {
    if (state.draggingGoalpost) {
      const svg = $("distChartSvg");
      if (!svg._scoreOfX) return;
      const rect = svg.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const newCutoff = Math.round(svg._scoreOfX(px) * 2) / 2;
      $("manual_cutoff").value = newCutoff;
      state.config.goalpost_mode = "manual";
      state.config.manual_cutoff = newCutoff;
      scheduleConfigPreview();
    } else if (state.draggingPsGoalpost) {
      const svg = $("psDistChartSvg");
      if (!svg._scoreOfX) return;
      const rect = svg.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const newCutoff = Math.round(svg._scoreOfX(px) * 2) / 2;
      $("ps_manual_cutoff").value = newCutoff;
      state.preseasonConfig.goalpost_mode = "manual";
      state.preseasonConfig.manual_cutoff = newCutoff;
      schedulePreseasonPreview();
    }
  });

  window.addEventListener("mouseup", () => {
    if (state.draggingGoalpost) {
      state.draggingGoalpost = false;
      commitConfigSave();
    }
    if (state.draggingPsGoalpost) {
      state.draggingPsGoalpost = false;
      commitPreseasonSave();
    }
  });

  // Tabs
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const target = btn.dataset.tab;
      $("tabRoster").classList.toggle("hidden", target !== "roster");
      $("tabLeagueRoster").classList.toggle("hidden", target !== "leagueRoster");
      $("tabSessions").classList.toggle("hidden", target !== "sessions");
      $("rosterControls").classList.toggle("hidden", target !== "roster");
      $("leagueRosterControls").classList.toggle("hidden", target !== "leagueRoster");
    });
  });

  // Clicking "X inactive excluded" jumps to League Roster filtered to Inactive
  $("btnInactiveIndicator").addEventListener("click", () => {
    const lrTabBtn = document.querySelector('.tab-btn[data-tab="leagueRoster"]');
    if (lrTabBtn) lrTabBtn.click();
    const inactChip = document.querySelector('#leagueRosterFilterChips .chip[data-filter="inactive"]');
    if (inactChip) inactChip.click();
  });

  // League Roster tab controls
  $("leagueRosterSearch").addEventListener("input", (e) => {
    state.leagueRosterSearch = e.target.value;
    renderLeagueRosterTab();
  });

  document.querySelectorAll("#leagueRosterFilterChips .chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      document.querySelectorAll("#leagueRosterFilterChips .chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      state.leagueRosterFilter = chip.dataset.filter;
      renderLeagueRosterTab();
    });
  });

  $("btnSyncUnassigned").addEventListener("click", async () => {
    try {
      const data = await api().sync_roster_from_goalpost(state.activeSeason, true);
      applyFullState(data);
    } catch (err) {
      showToast(`Sync failed: ${err}`, "error");
    }
  });

  $("btnSyncAllGoalpost").addEventListener("click", async () => {
    if (!confirm("Update EVERY scored driver's Current League Placement to match the Benchmark Score?")) {
      return;
    }
    try {
      const data = await api().sync_roster_from_goalpost(state.activeSeason, false);
      applyFullState(data);
    } catch (err) {
      showToast(`Sync failed: ${err}`, "error");
    }
  });

  const openAddDriverModal = () => {
    $("addDrvName").value = "";
    $("addDrvCustId").value = "";
    $("addDrvClass").value = "";
    $("addDrvNotes").value = "";
    openModal("addDriverModal");
    setTimeout(() => $("addDrvName").focus(), 40);
  };
  $("btnAddRosterDriver").addEventListener("click", openAddDriverModal);
  $("btnLrEmptyAdd").addEventListener("click", openAddDriverModal);
  $("btnLrEmptyImport").addEventListener("click", triggerFileImport);

  $("btnConfirmAddDriver").addEventListener("click", async () => {
    const name = $("addDrvName").value.trim();
    if (!name) {
      showToast("Please enter a driver name.", "error");
      return;
    }
    try {
      const data = await api().add_roster_driver(
        state.activeSeason,
        name,
        $("addDrvCustId").value.trim() || null,
        $("addDrvClass").value || null,
        $("addDrvNotes").value.trim()
      );
      closeModal("addDriverModal");
      applyFullState(data);
    } catch (err) {
      showToast(`Failed to add driver: ${err}`, "error");
    }
  });

  // Roster Search & Filter Chips
  $("driverSearch").addEventListener("input", (e) => {
    state.rosterSearch = e.target.value;
    renderRosterTable(getActiveSeasonEval());
  });

  document.querySelectorAll("#rosterFilterChips .chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      document.querySelectorAll("#rosterFilterChips .chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      state.rosterFilter = chip.dataset.filter;
      renderRosterTable(getActiveSeasonEval());
    });
  });

  // Sortable columns
  document.querySelectorAll("#rosterTable th[data-sort]").forEach((th) => {
    th.addEventListener("click", () => {
      const f = th.dataset.sort;
      if (state.sortField === f) {
        state.sortAsc = !state.sortAsc;
      } else {
        state.sortField = f;
        state.sortAsc = f === "rank" || f === "driver_name" || f === "assigned_class";
      }
      renderRosterTable(getActiveSeasonEval());
    });
  });

  // Save Driver Steward Profile
  $("btnSaveDriverProfile").addEventListener("click", async () => {
    if (!state.activeDriverKey) return;
    const drivers = (state.evaluation && state.evaluation.drivers) || [];
    const drv = drivers.find((d) => d.driver_key === state.activeDriverKey);
    try {
      const data = await api().update_driver_profile(
        state.activeSeason,
        state.activeDriverKey,
        $("drvLockedClass").value || null,
        Number($("drvStewardAdj").value) || 0,
        $("drvStewardNotes").value.trim(),
        drv ? drv.driver_name : null,
        $("drvCurrentLeagueClass").value || null,
        $("drvActiveStatus").value === "active",
        state.activeClass
      );
      closeModal("driverModal");
      applyFullState(data);
      showToast("Steward driver settings saved.", "success");
    } catch (err) {
      showToast(`Failed to save driver settings: ${err}`, "error");
    }
  });

  // Prompt Modal confirm
  $("btnPromptConfirm").addEventListener("click", async () => {
    const val = $("promptModalInput").value.trim();
    if (!val) return;
    closeModal("promptModal");
    if (state.promptCallback) {
      try {
        await state.promptCallback(val);
      } catch (err) {
        showToast(`Error: ${err}`, "error");
      }
    }
  });
  $("promptModalInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") $("btnPromptConfirm").click();
  });

  // Drag-and-drop CSV/JSON anywhere on window (ignores internal element drags like Result Override reordering)
  function isFileDrag(e) {
    if (state.awardsOverrideDragKey) return false;
    const types = e.dataTransfer && e.dataTransfer.types;
    if (!types) return false;
    return Array.from(types).includes("Files");
  }

  let dragDepth = 0;
  window.addEventListener("dragenter", (e) => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    dragDepth++;
    $("dropOverlay").classList.remove("hidden");
  });
  window.addEventListener("dragover", (e) => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
  });
  window.addEventListener("dragleave", (e) => {
    if (!isFileDrag(e)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) $("dropOverlay").classList.add("hidden");
  });
  window.addEventListener("drop", (e) => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    dragDepth = 0;
    $("dropOverlay").classList.add("hidden");
    const files = e.dataTransfer && e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
    if (!files.length) return;

    // Multi-file drop (anywhere) or any drop while in Awards workspace -> batch import
    if (files.length > 1 || state.workspace === "awards") {
      handleBatchDroppedFiles(files);
      return;
    }

    const file = files[0];
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const stype = state.workspace === "preseason" ? "preseason" : "race";
        const res = await api().preview_dropped_file(
          state.activeSeason,
          file.name,
          String(reader.result || ""),
          null,
          stype,
          state.activeClass
        );
        showImportPreviewModal(res);
      } catch (err) {
        showToast(`Could not parse dropped file: ${err}`, "error");
      }
    };
    reader.readAsText(file);
  });

  // Re-render visible SVG charts cleanly on window resize
  window.addEventListener("resize", () => {
    if (state.workspace === "preseason" && state.preseasonEvaluation) {
      renderPreseasonDistributionChart(getActivePreseasonEval());
      renderPreseasonTrendChart(state.preseasonEvaluation);
    } else if (state.evaluation) {
      renderDistributionChart(getActiveSeasonEval());
      renderTrendChart(state.evaluation);
    }
  });
}

function openPromptModal(title, label, defaultVal, callback) {
  $("promptModalTitle").textContent = title;
  $("promptModalLabel").textContent = label;
  $("promptModalInput").value = defaultVal || "";
  state.promptCallback = callback;
  openModal("promptModal");
  setTimeout(() => {
    $("promptModalInput").focus();
    $("promptModalInput").select();
  }, 40);
}

// Start when PyWebView injects `window.pywebview.api`
window.addEventListener("pywebviewready", initApp);
if (window.pywebview && window.pywebview.api) {
  initApp();
}
