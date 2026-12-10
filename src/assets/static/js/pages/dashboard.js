/**
 * PulseOps Executive Operations Dashboard Controller
 * Binds KPI cards, ApexCharts, regional sparklines, cluster health,
 * and recent operational/billing events to ./data.json via PulseOpsApi.
 */
(() => {
  let currentRange = "12m"
  let currentSearch = ""
  let activeEventId = null

  let revenueChart = null
  let planChart = null
  const sparkCharts = new Map()

  const isDarkTheme = () =>
    document.documentElement.getAttribute("data-bs-theme") === "dark"

  const getChartThemeColors = () => {
    const dark = isDarkTheme()
    return {
      textColor: dark ? "#94a3b8" : "#64748b",
      gridColor: dark ? "rgba(148, 163, 184, 0.14)" : "rgba(148, 163, 184, 0.22)",
      tooltipTheme: dark ? "dark" : "light",
    }
  }

  const renderKpis = (kpis) => {
    const container = document.getElementById("dashboard-kpis")
    if (!container) return
    const { escapeHtml } = window.PulseOpsUtils

    container.innerHTML = kpis
      .map((kpi) => {
        const badgeClass = kpi.deltaPositive ? "pulse-badge-success" : "pulse-badge-danger"
        return `
          <div class="col-12 col-sm-6 col-xl-3">
            <div class="card kpi-card h-100 mb-0">
              <div class="card-body p-4 d-flex flex-column justify-content-between">
                <div class="d-flex align-items-start justify-content-between gap-2 mb-3">
                  <div>
                    <span class="text-muted text-xs fw-semibold text-uppercase">${escapeHtml(kpi.label)}</span>
                    <div class="kpi-value mt-1">${escapeHtml(kpi.value)}</div>
                  </div>
                  <div class="stats-icon ${escapeHtml(kpi.accent || "indigo")}">
                    <i class="bi ${escapeHtml(kpi.icon || "bi-graph-up")}"></i>
                  </div>
                </div>
                <div class="d-flex align-items-center justify-content-between gap-2">
                  <span class="pulse-badge ${badgeClass}">${escapeHtml(kpi.delta)}</span>
                  <span class="text-xs text-muted text-truncate">${escapeHtml(kpi.subtitle)}</span>
                </div>
              </div>
            </div>
          </div>`
      })
      .join("")
  }

  const renderRevenueChart = (seriesData) => {
    const el = document.getElementById("chart-revenue-throughput")
    if (!el || typeof window.ApexCharts === "undefined") return

    const { textColor, gridColor, tooltipTheme } = getChartThemeColors()

    const options = {
      series: [
        {
          name: "MRR ($k)",
          type: "column",
          data: seriesData.revenue,
        },
        {
          name: "API Volume (M)",
          type: "area",
          data: seriesData.apiVolume,
        },
      ],
      chart: {
        height: 315,
        type: "line",
        toolbar: { show: false },
        fontFamily: "Nunito, sans-serif",
      },
      colors: ["#4f46e5", "#0ea5e9"],
      stroke: {
        width: [0, 3],
        curve: "smooth",
      },
      fill: {
        opacity: [0.92, 0.16],
        type: ["solid", "gradient"],
      },
      plotOptions: {
        bar: {
          borderRadius: 6,
          columnWidth: "44%",
        },
      },
      dataLabels: { enabled: false },
      labels: seriesData.labels,
      grid: {
        borderColor: gridColor,
        strokeDashArray: 4,
      },
      xaxis: {
        labels: { style: { colors: textColor } },
        axisBorder: { show: false },
      },
      yaxis: [
        {
          title: { text: "MRR ($k)", style: { color: textColor, fontWeight: 600 } },
          labels: {
            style: { colors: textColor },
            formatter: (val) => `$${Math.round(val)}k`,
          },
        },
        {
          opposite: true,
          title: { text: "API (M req)", style: { color: textColor, fontWeight: 600 } },
          labels: {
            style: { colors: textColor },
            formatter: (val) => `${Math.round(val)}M`,
          },
        },
      ],
      legend: {
        position: "top",
        horizontalAlign: "right",
        labels: { colors: textColor },
      },
      tooltip: {
        theme: tooltipTheme,
        shared: true,
        intersect: false,
      },
    }

    if (revenueChart) {
      revenueChart.destroy()
    }
    revenueChart = new window.ApexCharts(el, options)
    revenueChart.render()
  }

  const renderRegionalTraffic = (regions) => {
    const listEl = document.getElementById("regional-traffic-list")
    if (!listEl || typeof window.ApexCharts === "undefined") return
    const { escapeHtml } = window.PulseOpsUtils

    sparkCharts.forEach((chart) => chart.destroy())
    sparkCharts.clear()

    listEl.innerHTML = regions
      .map(
        (reg, idx) => `
      <div class="region-spark-item">
        <div class="d-flex justify-content-between align-items-center mb-1">
          <div class="d-flex align-items-center gap-2">
            <i class="bi bi-circle-fill ${escapeHtml(reg.dotClass)}" style="font-size: 0.55rem;"></i>
            <span class="fw-semibold small">${escapeHtml(reg.name)}</span>
          </div>
          <div class="d-flex align-items-center gap-2">
            <span class="fw-bold small">${escapeHtml(reg.requests)}</span>
            <span class="text-xs text-success fw-semibold">${escapeHtml(reg.delta)}</span>
          </div>
        </div>
        <div id="spark-region-${idx}" style="min-height: 46px;"></div>
      </div>`
      )
      .join("")

    regions.forEach((reg, idx) => {
      const target = document.getElementById(`spark-region-${idx}`)
      if (!target) return
      const chart = new window.ApexCharts(target, {
        series: [{ name: reg.name, data: reg.series }],
        chart: {
          type: "area",
          height: 46,
          sparkline: { enabled: true },
        },
        stroke: { curve: "smooth", width: 2 },
        fill: { opacity: 0.2 },
        colors: [reg.color],
        tooltip: {
          theme: isDarkTheme() ? "dark" : "light",
          fixed: { enabled: false },
          x: { show: false },
          marker: { show: false },
        },
      })
      chart.render()
      sparkCharts.set(idx, chart)
    })
  }

  const renderPlanDistribution = (planData) => {
    const el = document.getElementById("chart-plan-distribution")
    const summaryEl = document.getElementById("plan-breakdown-summary")
    if (!el || typeof window.ApexCharts === "undefined") return

    const { textColor, tooltipTheme } = getChartThemeColors()
    const { escapeHtml } = window.PulseOpsUtils

    if (planChart) {
      planChart.destroy()
    }

    planChart = new window.ApexCharts(el, {
      series: planData.series,
      labels: planData.labels,
      colors: ["#4f46e5", "#0ea5e9", "#10b981"],
      chart: {
        type: "donut",
        height: 250,
        fontFamily: "Nunito, sans-serif",
      },
      legend: {
        position: "bottom",
        labels: { colors: textColor },
      },
      plotOptions: {
        pie: {
          donut: {
            size: "62%",
            labels: {
              show: true,
              total: {
                show: true,
                label: "Plan Mix",
                color: textColor,
                formatter: () => "100%",
              },
            },
          },
        },
      },
      dataLabels: { enabled: false },
      tooltip: { theme: tooltipTheme },
    })
    planChart.render()

    if (summaryEl && Array.isArray(planData.mrrShare)) {
      summaryEl.innerHTML = `
        <div class="d-flex justify-content-around text-center pt-2 border-top border-secondary border-opacity-10">
          ${planData.labels
            .map(
              (label, i) => `
            <div>
              <div class="text-xs text-muted">${escapeHtml(label)}</div>
              <div class="fw-bold small">${escapeHtml(planData.mrrShare[i] || "")}</div>
            </div>`
            )
            .join("")}
        </div>`
    }
  }

  const renderClusters = (clusters) => {
    const container = document.getElementById("cluster-health-list")
    const countLabel = document.getElementById("cluster-count-label")
    if (!container) return
    const { escapeHtml } = window.PulseOpsUtils

    if (countLabel) {
      countLabel.textContent = `${clusters.length} region${clusters.length === 1 ? "" : "s"}`
    }

    container.innerHTML = clusters
      .map((c) => {
        const isHealthy = c.status.toLowerCase() === "healthy"
        const dotClass = isHealthy ? "online" : "degraded"
        const badgeClass = isHealthy ? "pulse-badge-success" : "pulse-badge-warning"
        const cpuBarClass = c.cpuPercent >= 75 ? "bg-warning" : "bg-primary"
        return `
          <div class="cluster-row">
            <div class="d-flex justify-content-between align-items-center mb-2">
              <div>
                <div class="fw-bold small">${escapeHtml(c.name)}</div>
                <div class="text-xs text-muted">${escapeHtml(c.region)} &middot; ${c.activeNodes} nodes</div>
              </div>
              <span class="pulse-badge ${badgeClass}">
                <span class="status-dot ${dotClass}"></span>
                ${escapeHtml(c.status)}
              </span>
            </div>
            <div class="d-flex justify-content-between text-xs text-muted mb-1">
              <span>CPU ${c.cpuPercent}% &middot; RAM ${c.memoryPercent}%</span>
              <span>Uptime ${escapeHtml(c.uptime)} &middot; ${c.latencyMs}ms</span>
            </div>
            <div class="progress progress-sm">
              <div class="progress-bar ${cpuBarClass}" role="progressbar"
                style="width: ${c.cpuPercent}%" aria-valuenow="${c.cpuPercent}" aria-valuemin="0" aria-valuemax="100"></div>
            </div>
          </div>`
      })
      .join("")
  }

  const renderTeamActivity = (items) => {
    const el = document.getElementById("team-activity-list")
    if (!el) return
    const { escapeHtml } = window.PulseOpsUtils

    el.innerHTML = items
      .map(
        (item) => `
      <div class="d-flex align-items-start gap-3 py-2 border-bottom border-secondary border-opacity-10">
        <div class="avatar avatar-md flex-shrink-0">
          <img src="${escapeHtml(item.avatar)}" alt="${escapeHtml(item.name)}">
        </div>
        <div class="flex-grow-1 min-w-0">
          <div class="d-flex justify-content-between align-items-center gap-2">
            <span class="fw-bold small text-truncate">${escapeHtml(item.name)}</span>
            <span class="text-xs text-muted flex-shrink-0">${escapeHtml(item.timeAgo)}</span>
          </div>
          <div class="text-xs text-primary mb-1">${escapeHtml(item.role)}</div>
          <p class="text-xs text-muted mb-0">${escapeHtml(item.message)}</p>
        </div>
      </div>`
      )
      .join("")
  }

  const renderRecentEvents = (events) => {
    const tbody = document.getElementById("dashboard-events-tbody")
    if (!tbody) return
    const { escapeHtml, formatCurrency, formatRelativeTime, getStatusBadgeClass } =
      window.PulseOpsUtils

    if (!events.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="4" class="text-center py-4 text-muted">
            No matching events in the current cluster/search filter.
          </td>
        </tr>`
      return
    }

    tbody.innerHTML = events
      .map((ev) => {
        const badgeClass = getStatusBadgeClass(ev.status)
        const impact =
          ev.amountUsd > 0 ? formatCurrency(ev.amountUsd) : `${ev.latencyMs} ms`
        return `
          <tr data-event-id="${escapeHtml(ev.id)}">
            <td>
              <div class="fw-bold small">${escapeHtml(ev.id)}</div>
              <div class="text-xs text-muted">${escapeHtml(formatRelativeTime(ev.timestamp))}</div>
            </td>
            <td>
              <div class="fw-semibold small">${escapeHtml(ev.tenant)}</div>
              <div class="text-xs text-muted">${escapeHtml(ev.service)} &middot; ${escapeHtml(ev.type)}</div>
            </td>
            <td>
              <span class="pulse-badge ${badgeClass}">${escapeHtml(ev.status)}</span>
            </td>
            <td class="text-end fw-semibold small">${escapeHtml(impact)}</td>
          </tr>`
      })
      .join("")

    tbody.querySelectorAll("tr[data-event-id]").forEach((row) => {
      row.addEventListener("click", () => openEventModal(row.dataset.eventId))
    })
  }

  const openEventModal = async (eventId) => {
    const ev = await window.PulseOpsApi.getEventById(eventId)
    if (!ev) return
    activeEventId = ev.id

    const { escapeHtml, formatCurrency, getStatusBadgeClass } = window.PulseOpsUtils
    const bodyEl = document.getElementById("event-detail-body")
    if (!bodyEl) return

    bodyEl.innerHTML = `
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <div>
          <h5 class="mb-0">${escapeHtml(ev.id)} &mdash; ${escapeHtml(ev.tenant)}</h5>
          <small class="text-muted">${escapeHtml(ev.service)} &middot; ${escapeHtml(ev.cluster.toUpperCase())} &middot; ${new Date(ev.timestamp).toLocaleString()}</small>
        </div>
        <span class="pulse-badge ${getStatusBadgeClass(ev.status)}">${escapeHtml(ev.status)}</span>
      </div>
      <p class="mb-3">${escapeHtml(ev.summary)}</p>
      <div class="row g-3 mb-3">
        <div class="col-6 col-md-3">
          <div class="p-2 rounded border border-secondary border-opacity-25">
            <div class="text-xs text-muted">Type</div>
            <div class="fw-bold small">${escapeHtml(ev.type)}</div>
          </div>
        </div>
        <div class="col-6 col-md-3">
          <div class="p-2 rounded border border-secondary border-opacity-25">
            <div class="text-xs text-muted">Owner</div>
            <div class="fw-bold small">${escapeHtml(ev.owner)}</div>
          </div>
        </div>
        <div class="col-6 col-md-3">
          <div class="p-2 rounded border border-secondary border-opacity-25">
            <div class="text-xs text-muted">Revenue</div>
            <div class="fw-bold small">${escapeHtml(formatCurrency(ev.amountUsd))}</div>
          </div>
        </div>
        <div class="col-6 col-md-3">
          <div class="p-2 rounded border border-secondary border-opacity-25">
            <div class="text-xs text-muted">Latency</div>
            <div class="fw-bold small">${ev.latencyMs} ms</div>
          </div>
        </div>
      </div>
      <div>
        <div class="text-xs text-muted fw-semibold text-uppercase mb-1">JSON Telemetry Payload</div>
        <pre class="json-viewer-pre">${escapeHtml(JSON.stringify(ev.payload || {}, null, 2))}</pre>
      </div>`

    const modalEl = document.getElementById("eventDetailModal")
    if (modalEl && window.bootstrap) {
      window.bootstrap.Modal.getOrCreateInstance(modalEl).show()
    }
  }

  const updateTelemetryStrip = (telemetry, cluster) => {
    const epEl = document.getElementById("telemetry-endpoint")
    const statusEl = document.getElementById("telemetry-status")
    const latEl = document.getElementById("telemetry-latency")
    const clusterEl = document.getElementById("telemetry-cluster")

    const labels = {
      all: "All Clusters",
      "us-east": "US-East Prod",
      "eu-west": "EU-West Prod",
      staging: "Staging EU-1",
    }

    if (epEl && telemetry?.endpoint) epEl.textContent = telemetry.endpoint
    if (statusEl && telemetry?.status) statusEl.textContent = `${telemetry.status} OK`
    if (latEl && telemetry?.durationMs !== undefined) {
      latEl.textContent = `Latency: ${telemetry.durationMs} ms`
    }
    if (clusterEl) clusterEl.textContent = labels[cluster] || cluster
  }

  const loadDashboard = async () => {
    const api = window.PulseOpsApi
    if (!api) return
    const cluster = api.getSelectedCluster()
    const errBanner = document.getElementById("dashboard-error-banner")

    try {
      const [overview, eventsRes] = await Promise.all([
        api.getOverview({ cluster, range: currentRange }),
        api.getEvents({ cluster, search: currentSearch, pageSize: 6 }),
      ])

      if (errBanner) errBanner.classList.add("d-none")

      const pName = document.getElementById("profile-card-name")
      const pHandle = document.getElementById("profile-card-handle")
      const pAvatar = document.getElementById("profile-card-avatar")
      if (pName) pName.textContent = overview.operator.name
      if (pHandle) pHandle.textContent = `${overview.operator.handle} · ${overview.operator.role}`
      if (pAvatar && overview.operator.avatar) pAvatar.src = overview.operator.avatar

      renderKpis(overview.kpis)
      renderRevenueChart(overview.revenueSeries)
      renderRegionalTraffic(overview.regionalTraffic)
      renderPlanDistribution(overview.planDistribution)
      renderClusters(overview.clusters)
      renderTeamActivity(overview.teamActivity)
      renderRecentEvents(eventsRes.items)
      updateTelemetryStrip(api.lastTelemetry, cluster)
    } catch (err) {
      console.error("Dashboard load error:", err)
      if (errBanner) {
        document.getElementById("dashboard-error-text").textContent = err.message
        errBanner.classList.remove("d-none")
      }
    }
  }

  const bindControls = () => {
    document.querySelectorAll(".range-toggle-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".range-toggle-btn").forEach((b) => {
          b.classList.remove("btn-primary", "active")
          b.classList.add("btn-outline-primary")
        })
        btn.classList.remove("btn-outline-primary")
        btn.classList.add("btn-primary", "active")
        currentRange = btn.dataset.range || "12m"
        loadDashboard()
      })
    })

    const refreshBtn = document.getElementById("refresh-dashboard-btn")
    if (refreshBtn) {
      refreshBtn.addEventListener("click", async () => {
        await loadDashboard()
        window.PulseOpsToast?.("Dashboard synced with ./data.json", "success")
      })
    }

    const logForm = document.getElementById("log-event-form")
    if (logForm) {
      logForm.addEventListener("submit", async (e) => {
        e.preventDefault()
        if (!logForm.checkValidity()) {
          logForm.classList.add("was-validated")
          return
        }

        const payload = {
          tenant: document.getElementById("ev-tenant").value,
          service: document.getElementById("ev-service").value,
          cluster: document.getElementById("ev-cluster").value,
          type: document.getElementById("ev-type").value,
          status: document.getElementById("ev-status").value,
          amountUsd: document.getElementById("ev-amount").value,
          latencyMs: document.getElementById("ev-latency").value,
          summary: document.getElementById("ev-summary").value,
        }

        const created = await window.PulseOpsApi.createEvent(payload)
        logForm.reset()
        logForm.classList.remove("was-validated")
        const modalEl = document.getElementById("logEventModal")
        window.bootstrap?.Modal.getInstance(modalEl)?.hide()
        window.PulseOpsToast?.(`Logged ${created.id} (${created.service})`, "success")
      })
    }

    document.getElementById("detail-mark-resolved-btn")?.addEventListener("click", async () => {
      if (!activeEventId) return
      await window.PulseOpsApi.updateEventStatus(activeEventId, "Resolved")
      await openEventModal(activeEventId)
      window.PulseOpsToast?.(`${activeEventId} marked Resolved`, "success")
    })

    document.getElementById("detail-mark-investigating-btn")?.addEventListener("click", async () => {
      if (!activeEventId) return
      await window.PulseOpsApi.updateEventStatus(activeEventId, "Investigating")
      await openEventModal(activeEventId)
      window.PulseOpsToast?.(`${activeEventId} flagged Investigating`, "warning")
    })

    document.getElementById("jsonInspectorModal")?.addEventListener("show.bs.modal", async () => {
      const pre = document.getElementById("json-inspector-pre")
      if (!pre) return
      const snapshot = await window.PulseOpsApi.getRawSnapshot()
      pre.textContent = JSON.stringify(snapshot, null, 2)
    })

    document.getElementById("copy-json-btn")?.addEventListener("click", async () => {
      const pre = document.getElementById("json-inspector-pre")
      if (!pre || !navigator.clipboard) return
      await navigator.clipboard.writeText(pre.textContent)
      window.PulseOpsToast?.("JSON snapshot copied to clipboard", "info")
    })

    window.addEventListener("pulseops:cluster-change", loadDashboard)
    window.addEventListener("pulseops:data-mutated", loadDashboard)
    window.addEventListener("pulseops:search-change", (e) => {
      currentSearch = e.detail?.query || ""
      loadDashboard()
    })
    window.addEventListener("pulseops:api-telemetry", (e) => {
      updateTelemetryStrip(e.detail, window.PulseOpsApi.getSelectedCluster())
    })

    const observer = new MutationObserver((mutations) => {
      if (mutations.some((m) => m.attributeName === "data-bs-theme")) {
        loadDashboard()
      }
    })
    observer.observe(document.documentElement, { attributes: true })
  }

  const init = () => {
    bindControls()
    loadDashboard()
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init)
  } else {
    init()
  }
})()
