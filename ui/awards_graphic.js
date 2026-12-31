/* EOR IMSA Distribution — Broadcast Post-Season Awards PNG Renderer (2x HiDPI Canvas)
 * Matches the Elbows Out Racing — IMSA Invitational poster aesthetic from power_ranking.js
 * (plus optional Dark Telemetry style), reusing the embedded EOR IMSA & manufacturer logos.
 * Displays ALL tied co-winners cleanly when an award ends in a tie.
 */

(function (global) {
  function getShared() {
    return global.EORPowerRanking || {};
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    const shared = getShared();
    if (shared.roundRectPath) return shared.roundRectPath(ctx, x, y, w, h, r);
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function truncateText(ctx, text, maxWidth) {
    const shared = getShared();
    if (shared.truncateText) return shared.truncateText(ctx, text, maxWidth);
    return String(text || "");
  }

  function drawPill(ctx, x, y, text, bg, border, fg, font, padX = 8, height = 22) {
    const shared = getShared();
    if (shared.drawPill) return shared.drawPill(ctx, x, y, text, bg, border, fg, font, padX, height);
    return 0;
  }

  function cleanDriverDisplayName(name) {
    const shared = getShared();
    if (shared.cleanDriverDisplayName) return shared.cleanDriverDisplayName(name);
    const raw = String(name || "").trim();
    if (!raw) return "";
    const cleaned = raw.replace(/\s*\d+\s*$/, "").trim();
    return cleaned || raw;
  }

  function detectManufacturer(carName, seriesClass, rowIdx) {
    const shared = getShared();
    if (shared.detectManufacturer) return shared.detectManufacturer(carName, seriesClass, rowIdx);
    return { id: "gt3", name: seriesClass || "GT3", color: "#2563eb", alt: "#1d4ed8" };
  }

  function drawMedalBadge(ctx, cx, cy, label, fill, stroke, fg) {
    ctx.save();
    roundRectPath(ctx, cx - 26, cy - 16, 52, 32, 16);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.font = "italic 900 15px 'Segoe UI', 'Arial', sans-serif";
    ctx.fillStyle = fg;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, cx, cy + 0.5);
    ctx.restore();
  }

  function buildPosterSections(awardsData, opts) {
    const ma = (awardsData && awardsData.manual_awards) || {};
    const aclass = (awardsData && awardsData.award_class) || "GTP";
    const includeStatAwards = opts.includeStatAwards !== false;

    const podiumRows = [];
    if (ma.first_place) {
      podiumRows.push({
        kind: "podium",
        badge: "1ST",
        badgeBg: "rgba(250, 204, 21, 0.96)",
        badgeBorder: "#fef08a",
        badgeFg: "#1a1200",
        accentColor: "#ca8a04",
        title: "CHAMPION",
        winners: [{ driverName: ma.first_place.driver_name, carName: ma.first_place.car_name }],
        rightPrimary: "1ST PLACE",
        rightSub: ma.first_place.wins
          ? `${ma.first_place.wins}W · ${ma.first_place.podiums} POD`
          : `${ma.first_place.races_count} RACES`,
        hasTie: false,
      });
    }
    if (ma.second_place) {
      podiumRows.push({
        kind: "podium",
        badge: "2ND",
        badgeBg: "rgba(226, 232, 240, 0.95)",
        badgeBorder: "#ffffff",
        badgeFg: "#0f172a",
        accentColor: "#64748b",
        title: "RUNNER-UP",
        winners: [{ driverName: ma.second_place.driver_name, carName: ma.second_place.car_name }],
        rightPrimary: "2ND PLACE",
        rightSub: ma.second_place.podiums
          ? `${ma.second_place.podiums} PODIUMS`
          : `${ma.second_place.races_count} RACES`,
        hasTie: false,
      });
    }
    if (ma.third_place) {
      podiumRows.push({
        kind: "podium",
        badge: "3RD",
        badgeBg: "rgba(217, 119, 6, 0.95)",
        badgeBorder: "#fed7aa",
        badgeFg: "#ffffff",
        accentColor: "#b45309",
        title: "3RD PLACE",
        winners: [{ driverName: ma.third_place.driver_name, carName: ma.third_place.car_name }],
        rightPrimary: "3RD PLACE",
        rightSub: ma.third_place.podiums
          ? `${ma.third_place.podiums} PODIUMS`
          : `${ma.third_place.races_count} RACES`,
        hasTie: false,
      });
    }
    if (ma.team_champion) {
      podiumRows.push({
        kind: "team",
        badge: "TEAM",
        badgeBg: "rgba(250, 204, 21, 0.95)",
        badgeBorder: "#fef08a",
        badgeFg: "#1a1200",
        accentColor: "#b45309",
        title: "TEAM CHAMPION",
        winners: [{ driverName: ma.team_champion, carName: "" }],
        rightPrimary: "TEAM CHAMP",
        rightSub: `${aclass} CONSTRUCTORS / TEAMS`,
        hasTie: false,
      });
    }

    const specialRows = [];
    if (ma.rookie_of_year) {
      specialRows.push({
        kind: "special",
        badge: "ROTY",
        badgeBg: "rgba(16, 185, 129, 0.95)",
        badgeBorder: "#a7f3d0",
        badgeFg: "#022c22",
        accentColor: "#059669",
        title: "ROOKIE OF THE YEAR",
        winners: [{ driverName: ma.rookie_of_year.driver_name, carName: ma.rookie_of_year.car_name }],
        rightPrimary: "ROOKIE OF THE YEAR",
        rightSub: `${ma.rookie_of_year.races_count} RACES`,
        hasTie: false,
      });
    }
    if (ma.best_of_rest) {
      specialRows.push({
        kind: "special",
        badge: "BOTR",
        badgeBg: "rgba(249, 115, 22, 0.95)",
        badgeBorder: "#fed7aa",
        badgeFg: "#1c0a00",
        accentColor: "#ea580c",
        title: "BEST OF THE REST",
        winners: [{ driverName: ma.best_of_rest.driver_name, carName: ma.best_of_rest.car_name }],
        rightPrimary: "BEST OF THE REST",
        rightSub: `${ma.best_of_rest.races_count} RACES`,
        hasTie: false,
      });
    }

    const accentPalette = {
      quali: { bg: "#0284c7", badgeBg: "#38bdf8", badgeFg: "#082f49" },
      amber: { bg: "#d97706", badgeBg: "#fbbf24", badgeFg: "#1c1200" },
      gtd: { bg: "#059669", badgeBg: "#34d399", badgeFg: "#022c22" },
      racecraft: { bg: "#7c3aed", badgeBg: "#c4b5fd", badgeFg: "#1e1040" },
      gtp: { bg: "#ea580c", badgeBg: "#fb923c", badgeFg: "#1c0a00" },
    };

    const statRows = [];
    if (includeStatAwards) {
      for (const aw of (awardsData && awardsData.awards) || []) {
        const awWinners = aw.winners && aw.winners.length ? aw.winners : aw.winner ? [aw.winner] : [];
        if (!awWinners.length) continue;
        const pal = accentPalette[aw.accent] || accentPalette.amber;
        const firstW = awWinners[0];
        const shortLabel =
          aw.id === "p1"
            ? "P1 AWARD"
            : aw.id === "clincher"
              ? "CLINCHER"
              : aw.id === "surgeon"
                ? "SURGEON"
                : aw.id === "infiltrator"
                  ? "INFILTRATOR"
                  : "MR./MRS. CONSISTENT";
        const isTie = Boolean(aw.has_tie && awWinners.length > 1);
        statRows.push({
          kind: "stat",
          badge: aw.icon || "★",
          badgeBg: pal.badgeBg,
          badgeBorder: "rgba(255,255,255,0.45)",
          badgeFg: pal.badgeFg,
          accentColor: pal.bg,
          title: shortLabel,
          subtitle: aw.subtitle,
          winners: awWinners.map((w) => ({
            driverName: w.driver_name,
            carName: w.car_name,
            secondaryDisplay: w.secondary_display,
          })),
          rightPrimary: firstW.primary_display,
          rightSub: isTie ? `${awWinners.length}-WAY TIE` : firstW.secondary_display,
          hasTie: isTie,
        });
      }
    }

    const sections = [];
    if (podiumRows.length) {
      sections.push({
        title: `${aclass.toUpperCase()} CHAMPIONSHIP PODIUM`,
        rightHeader: "HONOR",
        rows: podiumRows,
      });
    }
    if (specialRows.length) {
      sections.push({
        title: "SPECIAL HONORS",
        rightHeader: "AWARD",
        rows: specialRows,
      });
    }
    if (statRows.length) {
      sections.push({
        title: "SEASON STATISTICAL AWARDS",
        rightHeader: "WINNING STAT",
        rows: statRows,
      });
    }
    return sections;
  }

  function rowHeightFor(row, baseH, multiLineStep) {
    const count = (row.winners && row.winners.length) || 1;
    if (count <= 1) return baseH;
    return baseH + (count - 1) * multiLineStep;
  }

  /**
   * Official IMSA WeatherTech SportsCar Championship class color gradients
   * (from the official IMSA class color to a lighter version of that color).
   * - GTP:     Black → Lighter Graphite/Silver
   * - LMP2:    IMSA Blue → Lighter Sky Blue
   * - GTD Pro: IMSA Red → Lighter Crimson/Coral Red
   * - GTD/GT3: IMSA Green → Lighter Emerald Green
   */
  function getImsaClassGradientPalette(awardClass) {
    const cls = String(awardClass || "GTP").trim().toUpperCase();
    if (cls === "LMP2") {
      return {
        stops: ["#003594", "#0b57d0", "#2582f6", "#56b4ff"],
        glow: "rgba(147, 197, 253, 0.24)",
        cardBorder: "rgba(255, 255, 255, 0.14)",
        accent: "#2582f6",
        accentLight: "#93c5fd",
        badgeBg: "rgba(37, 130, 246, 0.22)",
        badgeBorder: "rgba(86, 180, 255, 0.7)",
      };
    }
    if (cls === "GTD PRO") {
      return {
        stops: ["#b80d19", "#dc1b28", "#f43f4a", "#ff6f75"],
        glow: "rgba(254, 202, 202, 0.22)",
        cardBorder: "rgba(255, 255, 255, 0.14)",
        accent: "#dc1b28",
        accentLight: "#fca5a5",
        badgeBg: "rgba(220, 27, 40, 0.22)",
        badgeBorder: "rgba(255, 111, 117, 0.7)",
      };
    }
    if (cls === "GTD" || cls === "GT3") {
      return {
        stops: ["#006837", "#048f50", "#10b972", "#4ade9c"],
        glow: "rgba(167, 243, 208, 0.22)",
        cardBorder: "rgba(255, 255, 255, 0.14)",
        accent: "#10b972",
        accentLight: "#6ee7b7",
        badgeBg: "rgba(16, 185, 114, 0.22)",
        badgeBorder: "rgba(74, 222, 156, 0.7)",
      };
    }
    // GTP (Official IMSA Black / White plate → lighter graphite/silver gradient)
    return {
      stops: ["#12141a", "#232732", "#3e4556", "#646f85"],
      glow: "rgba(226, 232, 240, 0.18)",
      cardBorder: "rgba(255, 255, 255, 0.26)",
      accent: "#94a3b8",
      accentLight: "#f1f5f9",
      badgeBg: "rgba(241, 245, 249, 0.14)",
      badgeBorder: "rgba(226, 232, 240, 0.65)",
    };
  }

  function renderPostSeasonAwardsCanvas(canvas, opts) {
    if (!canvas || !opts || !opts.awardsData) return;
    const theme = opts.theme || "imsa_class";
    if (theme === "dark") {
      renderDarkAwardsCanvas(canvas, opts);
    } else {
      renderEorImsaAwardsCanvas(canvas, opts);
    }
  }

  /**
   * IMSA CLASS-COLOR GRADIENT POST-SEASON AWARDS POSTER
   */
  function renderEorImsaAwardsCanvas(canvas, opts) {
    const shared = getShared();
    const data = opts.awardsData;
    const aclass = String(data.award_class || "GTP").toUpperCase();
    const baseClass = String(data.base_series_class || "GTP").toUpperCase();
    const palette = getImsaClassGradientPalette(aclass);
    const colorMode = opts.colorMode || "manufacturer"; // "manufacturer" | "accent"
    const showSub = opts.showSubStats !== false;
    const showLogos = opts.showManufacturerLogos !== false;
    const sections = buildPosterSections(data, opts);

    const W = 1120;
    const DPR = 2;
    const outerPadX = 56;
    const headerH = 314;
    const cardPadTop = 28;
    const cardPadBot = 28;
    const secHeadH = 44;
    const secGap = 24;
    const baseRowH = 56;
    const multiStep = 38;
    const rowGap = 9;

    let cardContentH = 0;
    if (!sections.length) {
      cardContentH = 120;
    } else {
      sections.forEach((sec, idx) => {
        const rowsH = sec.rows.reduce((sum, r) => sum + rowHeightFor(r, baseRowH, multiStep), 0);
        cardContentH += secHeadH + rowsH + Math.max(0, sec.rows.length - 1) * rowGap;
        if (idx < sections.length - 1) cardContentH += secGap;
      });
    }

    const cardH = cardPadTop + cardContentH + cardPadBot;
    const footerH = 66;
    const H = headerH + cardH + footerH;

    canvas.width = W * DPR;
    canvas.height = H * DPR;
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;

    const ctx = canvas.getContext("2d");
    ctx.scale(DPR, DPR);

    // 1. Official IMSA Class Color → Lighter Class Color Gradient Background
    const bgGrad = ctx.createLinearGradient(0, 0, W, H * 0.78);
    bgGrad.addColorStop(0, palette.stops[0]);
    bgGrad.addColorStop(0.42, palette.stops[1]);
    bgGrad.addColorStop(0.78, palette.stops[2]);
    bgGrad.addColorStop(1, palette.stops[3]);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    const radGlow = ctx.createRadialGradient(W * 0.84, H * 0.14, 24, W * 0.84, H * 0.14, 680);
    radGlow.addColorStop(0, palette.glow);
    radGlow.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = radGlow;
    ctx.fillRect(0, 0, W, H);

    // 2. Centered Official Elbows Out Racing — IMSA Invitational Logo
    if (shared.ensureEorLogoLoaded) {
      const logoImg = shared.ensureEorLogoLoaded(() => renderEorImsaAwardsCanvas(canvas, opts));
      if (logoImg && logoImg.complete && logoImg.naturalWidth > 0) {
        const targetH = 232;
        const targetW = targetH * (logoImg.naturalWidth / logoImg.naturalHeight);
        const lx = (W - targetW) / 2;
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(logoImg, lx, 16, targetW, targetH);
        ctx.restore();
      }
    }

    // Banner line above black container
    ctx.save();
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    const customTitle = (opts.customTitle || "").trim();
    const bannerText = (
      customTitle || `${aclass} POST-SEASON AWARDS — ${data.season_name || "SEASON"}`
    ).toUpperCase();
    ctx.font = "italic 800 30px 'Segoe UI', 'Arial', sans-serif";
    ctx.shadowColor = "rgba(0, 0, 0, 0.36)";
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 2;
    ctx.fillStyle = "#ffffff";
    ctx.fillText(truncateText(ctx, bannerText, W - outerPadX * 2), W / 2, 284);
    ctx.restore();

    // 3. Solid Pitch-Black Rounded Container Card
    const cardX = outerPadX;
    const cardY = headerH;
    const cardW = W - outerPadX * 2;

    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.42)";
    ctx.shadowBlur = 26;
    ctx.shadowOffsetY = 8;
    roundRectPath(ctx, cardX, cardY, cardW, cardH, 28);
    ctx.fillStyle = "#000000";
    ctx.fill();
    if (palette.cardBorder) {
      ctx.strokeStyle = palette.cardBorder;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.restore();

    if (!sections.length) {
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "italic 700 18px 'Segoe UI', sans-serif";
      ctx.fillStyle = "#94a3b8";
      ctx.fillText("Select Championship Podium / Special Awards or upload race JSONs to render graphic.", W / 2, cardY + cardH / 2);
      ctx.restore();
    } else {
      const colLeftX = cardX + 26;
      const colW = cardW - 52;
      let curY = cardY + cardPadTop;

      sections.forEach((sec, sIdx) => {
        ctx.save();
        ctx.textBaseline = "middle";
        ctx.textAlign = "left";
        ctx.font = "italic 800 26px 'Segoe UI', 'Arial', sans-serif";
        ctx.fillStyle = "#ffffff";
        ctx.fillText(sec.title, colLeftX + 6, curY + 18);

        ctx.textAlign = "right";
        ctx.font = "italic 800 13.5px 'Segoe UI', 'Arial', sans-serif";
        ctx.fillStyle = "#cbd5e1";
        ctx.fillText(sec.rightHeader, colLeftX + colW - 16, curY + 21);
        ctx.restore();

        curY += secHeadH;

        sec.rows.forEach((row, rIdx) => {
          const winners = row.winners || [];
          const isMulti = winners.length > 1;
          const rowH = rowHeightFor(row, baseRowH, multiStep);
          const firstMake =
            winners[0] && winners[0].carName
              ? detectManufacturer(winners[0].carName, baseClass, rIdx)
              : null;

          let pillColor = row.accentColor || "#d97706";
          if (row.kind === "team") {
            pillColor = "#1f2937";
          } else if (isMulti) {
            // Use the award's clean accent color when co-winners drive different cars
            pillColor = row.accentColor || "#d97706";
          } else if (colorMode === "manufacturer" && firstMake) {
            pillColor = firstMake.color;
          }

          // Pill bar (radius stays graceful for taller multi-winner bars)
          const radius = isMulti ? 22 : rowH / 2;
          ctx.save();
          roundRectPath(ctx, colLeftX, curY, colW, rowH, radius);
          ctx.fillStyle = pillColor;
          ctx.fill();

          if (row.kind === "team") {
            ctx.strokeStyle = "rgba(250, 204, 21, 0.72)";
            ctx.lineWidth = 2;
            ctx.stroke();
          }

          const gloss = ctx.createLinearGradient(0, curY, 0, curY + rowH);
          gloss.addColorStop(0, "rgba(255, 255, 255, 0.16)");
          gloss.addColorStop(0.45, "rgba(255, 255, 255, 0.0)");
          gloss.addColorStop(1, "rgba(0, 0, 0, 0.18)");
          ctx.fillStyle = gloss;
          ctx.fill();
          ctx.restore();

          // Left medal / icon badge centered vertically
          drawMedalBadge(
            ctx,
            colLeftX + 38,
            curY + rowH / 2,
            row.badge,
            row.badgeBg,
            row.badgeBorder,
            row.badgeFg
          );

          // Right-aligned hero stat + optional sub-pill
          const rightEdgeX = colLeftX + colW - 24;
          ctx.save();
          ctx.shadowColor = "rgba(0, 0, 0, 0.36)";
          ctx.shadowBlur = 4;
          ctx.shadowOffsetY = 1;
          ctx.textAlign = "right";
          ctx.textBaseline = "middle";
          ctx.font =
            row.kind === "stat"
              ? "italic 900 22px 'Segoe UI', 'Arial', sans-serif"
              : "italic 900 18px 'Segoe UI', 'Arial', sans-serif";
          ctx.fillStyle = row.kind === "team" ? "#fde047" : "#ffffff";
          const rightValText = String(row.rightPrimary || "").toUpperCase();
          const rightValW = ctx.measureText(rightValText).width;
          ctx.fillText(rightValText, rightEdgeX, curY + rowH / 2 + (isMulti && showSub ? -10 : 1));
          ctx.restore();

          let nameMaxRight = rightEdgeX - rightValW - 16;

          if (showSub && row.rightSub) {
            ctx.save();
            ctx.font = "700 11px Consolas, monospace";
            const subText = truncateText(ctx, String(row.rightSub).toUpperCase(), 210);
            const sw = ctx.measureText(subText).width + 16;
            if (isMulti) {
              // Stack the TIE pill neatly under the hero stat on multi-winner rows
              const sx = rightEdgeX - sw;
              const sy = curY + rowH / 2 + 8;
              roundRectPath(ctx, sx, sy, sw, 22, 11);
              ctx.fillStyle = "rgba(250, 204, 21, 0.92)";
              ctx.fill();
              ctx.fillStyle = "#1c1200";
              ctx.textAlign = "left";
              ctx.textBaseline = "middle";
              ctx.fillText(subText, sx + 8, sy + 11.5);
              nameMaxRight = Math.min(nameMaxRight, sx - 14);
            } else {
              const sx = rightEdgeX - rightValW - 14 - sw;
              if (sx > colLeftX + 340) {
                roundRectPath(ctx, sx, curY + (rowH - 24) / 2, sw, 24, 12);
                ctx.fillStyle = "rgba(0, 0, 0, 0.34)";
                ctx.fill();
                ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
                ctx.textAlign = "left";
                ctx.textBaseline = "middle";
                ctx.fillText(subText, sx + 8, curY + rowH / 2 + 0.5);
                nameMaxRight = sx - 12;
              }
            }
            ctx.restore();
          }

          // Award Title tag pill (for stat / special awards)
          let contentStartX = colLeftX + 78;
          if (row.kind === "stat" || row.kind === "special") {
            const tagW = drawPill(
              ctx,
              contentStartX,
              curY + (rowH - 24) / 2,
              row.title,
              "rgba(0, 0, 0, 0.42)",
              "rgba(255, 255, 255, 0.35)",
              "#ffffff",
              "800 11.5px Consolas, monospace",
              9,
              24
            );
            contentStartX += tagW + 12;
          }

          // Draw EVERY winner line (1 line normally, stacked full lines on a tie!)
          winners.forEach((w, wIdx) => {
            const lineCy = isMulti
              ? curY + 28 + wIdx * multiStep
              : curY + rowH / 2;

            let lineNameX = contentStartX;
            const wMake = w.carName ? detectManufacturer(w.carName, baseClass, rIdx + wIdx) : null;
            if (showLogos && row.kind !== "team" && wMake && shared.drawManufacturerBadge) {
              shared.drawManufacturerBadge(ctx, wMake.id, contentStartX + 18, lineCy, () => {
                renderEorImsaAwardsCanvas(canvas, opts);
              });
              lineNameX = contentStartX + 46;
            }

            ctx.save();
            ctx.shadowColor = "rgba(0, 0, 0, 0.38)";
            ctx.shadowBlur = 4;
            ctx.shadowOffsetY = 1;
            ctx.textAlign = "left";
            ctx.textBaseline = "middle";
            ctx.font = isMulti
              ? "italic 800 21px 'Segoe UI', 'Arial', sans-serif"
              : "italic 800 24px 'Segoe UI', 'Arial', sans-serif";
            ctx.fillStyle = "#ffffff";
            const rawLabel = row.kind === "team" ? String(w.driverName || "") : cleanDriverDisplayName(w.driverName);
            const displayName = rawLabel.toUpperCase();
            const drawn = truncateText(
              ctx,
              displayName,
              Math.max(80, nameMaxRight - lineNameX)
            );
            ctx.fillText(drawn, lineNameX, lineCy + 1);
            ctx.restore();
          });

          curY += rowH + rowGap;
        });

        if (sIdx < sections.length - 1) {
          curY += secGap - rowGap;
        }
      });
    }

    // 4. Footer Strip
    const fy = cardY + cardH;
    const racesCnt = data.total_races || 0;
    const minRaces = data.min_races || 1;
    const metaTop = `${(data.season_name || "EOR LEAGUE").toUpperCase()} · ${aclass} POST-SEASON AWARDS`;
    const metaBot = `${racesCnt} RACES ANALYZED · MIN ${minRaces} RACE${minRaces === 1 ? "" : "S"} FOR ALL AWARDS · ELBOWS OUT RACING`;

    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "italic 700 13px 'Segoe UI', sans-serif";
    ctx.fillStyle = "rgba(255, 255, 255, 0.95)";
    ctx.fillText(metaTop, W / 2, fy + 24);
    ctx.font = "600 11.5px Consolas, monospace";
    ctx.fillStyle = "rgba(255, 255, 255, 0.80)";
    ctx.fillText(metaBot, W / 2, fy + 45);
    ctx.restore();
  }

  /**
   * DARK TELEMETRY POST-SEASON AWARDS POSTER
   */
  function renderDarkAwardsCanvas(canvas, opts) {
    const shared = getShared();
    const data = opts.awardsData;
    const aclass = String(data.award_class || "GTP").toUpperCase();
    const baseClass = String(data.base_series_class || "GTP").toUpperCase();
    const palette = getImsaClassGradientPalette(aclass);
    const showSub = opts.showSubStats !== false;
    const showLogos = opts.showManufacturerLogos !== false;
    const sections = buildPosterSections(data, opts);

    const W = 1120;
    const DPR = 2;
    const padX = 38;
    const headerH = 132;
    const footerH = 54;
    const secHeadH = 38;
    const secGap = 20;
    const baseRowH = 58;
    const multiStep = 34;
    const rowGap = 8;

    let bodyH = 120;
    if (sections.length) {
      bodyH = 14;
      sections.forEach((sec, idx) => {
        const rowsH = sec.rows.reduce((sum, r) => sum + rowHeightFor(r, baseRowH, multiStep), 0);
        bodyH += secHeadH + rowsH + Math.max(0, sec.rows.length - 1) * rowGap;
        if (idx < sections.length - 1) bodyH += secGap;
      });
      bodyH += 22;
    }

    const H = headerH + bodyH + footerH;
    canvas.width = W * DPR;
    canvas.height = H * DPR;
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;

    const ctx = canvas.getContext("2d");
    ctx.scale(DPR, DPR);

    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, "#090e1a");
    bgGrad.addColorStop(0.5, "#0b1120");
    bgGrad.addColorStop(1, "#080c15");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    const barGrad = ctx.createLinearGradient(0, 0, W, 0);
    barGrad.addColorStop(0, palette.stops[0]);
    barGrad.addColorStop(0.5, palette.stops[2]);
    barGrad.addColorStop(1, palette.stops[3]);
    ctx.fillStyle = barGrad;
    ctx.fillRect(0, 0, W, 5);

    roundRectPath(ctx, padX, 34, 82, 36, 7);
    ctx.fillStyle = palette.badgeBg;
    ctx.fill();
    ctx.strokeStyle = palette.badgeBorder;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.font = "800 13px Consolas, monospace";
    ctx.fillStyle = palette.accentLight;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(aclass, padX + 41, 52.5);

    const customTitle = (opts.customTitle || "").trim();
    const title = (customTitle || `EOR ${aclass} POST-SEASON AWARDS`).toUpperCase();
    ctx.textAlign = "left";
    ctx.font = "800 28px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = "#f8fafc";
    ctx.fillText(truncateText(ctx, title, W - padX * 2 - 110), padX + 96, 46);

    ctx.font = "600 13px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = "#93a4be";
    ctx.fillText(
      `${data.season_name || "Season"}  ·  ${data.total_races || 0} Races Analyzed  ·  Min ${data.min_races || 1} Race(s) for All Awards`,
      padX + 96,
      78
    );

    ctx.strokeStyle = "#1f2c44";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, headerH - 12);
    ctx.lineTo(W - padX, headerH - 12);
    ctx.stroke();

    const contentW = W - padX * 2;
    let curY = headerH + 6;

    if (!sections.length) {
      ctx.textAlign = "center";
      ctx.font = "600 16px 'Segoe UI', sans-serif";
      ctx.fillStyle = "#647692";
      ctx.fillText("Select Championship Podium / Special Awards or upload race JSONs to render graphic.", W / 2, headerH + 60);
    } else {
      sections.forEach((sec, sIdx) => {
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.font = "800 13px Consolas, monospace";
        ctx.fillStyle = "#fbbf24";
        ctx.fillText(sec.title, padX + 4, curY + 16);

        ctx.textAlign = "right";
        ctx.font = "700 11px Consolas, monospace";
        ctx.fillStyle = "#647692";
        ctx.fillText(sec.rightHeader, W - padX - 10, curY + 16);

        curY += secHeadH;

        sec.rows.forEach((row, rIdx) => {
          const winners = row.winners || [];
          const isMulti = winners.length > 1;
          const rowH = rowHeightFor(row, baseRowH, multiStep);

          roundRectPath(ctx, padX, curY, contentW, rowH, 9);
          ctx.fillStyle = rIdx % 2 === 0 ? "#121b2c" : "#0f1726";
          ctx.fill();
          ctx.strokeStyle = row.kind === "team" ? "rgba(245, 158, 11, 0.5)" : "#1e2a40";
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.fillStyle = row.accentColor || "#f59e0b";
          roundRectPath(ctx, padX, curY + 7, 4, rowH - 14, 2);
          ctx.fill();

          drawMedalBadge(
            ctx,
            padX + 40,
            curY + rowH / 2,
            row.badge,
            row.badgeBg,
            row.badgeBorder,
            row.badgeFg
          );

          // Award title header line
          const headerX = padX + 80;
          ctx.textAlign = "left";
          ctx.font = "700 11px Consolas, monospace";
          ctx.fillStyle = "#94a3b8";
          const hdrText = row.title + (row.subtitle ? ` — ${row.subtitle.toUpperCase()}` : "");
          ctx.fillText(hdrText, headerX, curY + 17);

          if (isMulti) {
            const hdrW = ctx.measureText(hdrText).width;
            drawPill(
              ctx,
              headerX + hdrW + 8,
              curY + 8,
              `${winners.length}-WAY TIE`,
              "rgba(245, 158, 11, 0.22)",
              "rgba(245, 158, 11, 0.65)",
              "#fde68a",
              "800 10px Consolas, monospace",
              6,
              18
            );
          }

          // Render every winner line (with manufacturer logo + full name)
          winners.forEach((w, wIdx) => {
            const lineY = isMulti ? curY + 41 + wIdx * multiStep : curY + 39;
            let textX = headerX;
            const wMake = w.carName ? detectManufacturer(w.carName, baseClass, rIdx + wIdx) : null;
            if (showLogos && row.kind !== "team" && wMake && shared.drawManufacturerBadge) {
              shared.drawManufacturerBadge(ctx, wMake.id, headerX + 14, lineY, () => {
                renderDarkAwardsCanvas(canvas, opts);
              });
              textX = headerX + 42;
            }
            ctx.textAlign = "left";
            ctx.font = isMulti
              ? "800 16.5px 'Segoe UI', system-ui, sans-serif"
              : "800 18px 'Segoe UI', system-ui, sans-serif";
            ctx.fillStyle = "#f8fafc";
            const rawLabel = row.kind === "team" ? String(w.driverName || "") : cleanDriverDisplayName(w.driverName);
            const drawnName = truncateText(ctx, rawLabel, contentW - 360);
            ctx.fillText(drawnName, textX, lineY);
          });

          // Right side: Primary Stat + optional secondary
          ctx.textAlign = "right";
          ctx.font = "800 18px Consolas, monospace";
          ctx.fillStyle = "#fde68a";
          ctx.fillText(
            String(row.rightPrimary || ""),
            W - padX - 18,
            showSub && row.rightSub ? curY + rowH / 2 - 9 : curY + rowH / 2
          );

          if (showSub && row.rightSub) {
            ctx.font = "600 11px 'Segoe UI', system-ui, sans-serif";
            ctx.fillStyle = "#93a4be";
            ctx.fillText(truncateText(ctx, row.rightSub, 280), W - padX - 18, curY + rowH / 2 + 12);
          }

          curY += rowH + rowGap;
        });

        if (sIdx < sections.length - 1) curY += secGap - rowGap;
      });
    }

    const fy = H - footerH;
    ctx.strokeStyle = "#1b263b";
    ctx.beginPath();
    ctx.moveTo(padX, fy + 6);
    ctx.lineTo(W - padX, fy + 6);
    ctx.stroke();
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = "600 11.5px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = "#647692";
    ctx.fillText("Elbows Out Racing · IMSA Invitational Post-Season Awards", padX, fy + 29);
    ctx.textAlign = "right";
    ctx.fillText(`${new Date().toISOString().slice(0, 10)}`, W - padX, fy + 29);
  }

  global.EORAwardsGraphic = { renderPostSeasonAwardsCanvas };
})(window);
