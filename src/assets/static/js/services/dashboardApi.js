/**
 * PulseOps Mock REST API Service
 * Fetches ./data.json, simulates REST API endpoints with query filtering,
 * sorting, pagination, mutations persisted in localStorage, and live telemetry.
 */
(() => {
  const STORAGE_KEY = "pulseops_state_v1"
  const CLUSTER_KEY = "pulseops_selected_cluster"
  const DATA_URL = "./data.json"

  const escapeHtml = (value) => {
    if (value === null || value === undefined) return ""
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;")
  }

  const formatCurrency = (amount) =>
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(Number(amount || 0))

  const formatRelativeTime = (isoString) => {
    const diffMs = Date.now() - new Date(isoString).getTime()
    if (!Number.isFinite(diffMs)) return isoString
    const mins = Math.max(0, Math.round(diffMs / 60000))
    if (mins < 1) return "just now"
    if (mins < 60) return `${mins}m ago`
    const hours = Math.round(mins / 60)
    if (hours < 24) return `${hours}h ago`
    return `${Math.round(hours / 24)}d ago`
  }

  const getStatusBadgeClass = (status) => {
    const normalized = String(status || "").toLowerCase()
    if (["healthy", "completed", "resolved"].includes(normalized)) {
      return "pulse-badge-success"
    }
    if (["degraded", "investigating", "warning"].includes(normalized)) {
      return "pulse-badge-warning"
    }
    if (["critical", "failed"].includes(normalized)) {
      return "pulse-badge-danger"
    }
    return "pulse-badge-primary"
  }

  class DashboardApiService {
    constructor() {
      this._baseData = null
      this._state = null
      this._loadingPromise = null
      this.lastTelemetry = {
        endpoint: "GET /api/v1/overview",
        status: 200,
        durationMs: 0,
        source: DATA_URL,
        updatedAt: new Date().toISOString(),
      }
    }

    async _ensureLoaded(forceFetch = false) {
      if (this._state && !forceFetch) return this._state
      if (this._loadingPromise && !forceFetch) return this._loadingPromise

      this._loadingPromise = (async () => {
        const start = performance.now()
        const response = await fetch(DATA_URL, { cache: "no-store" })
        if (!response.ok) {
          throw new Error(`Failed to fetch ${DATA_URL} (HTTP ${response.status})`)
        }
        const json = await response.json()
        this._baseData = json

        const saved = localStorage.getItem(STORAGE_KEY)
        if (saved && !forceFetch) {
          try {
            const parsed = JSON.parse(saved)
            this._state = {
              ...structuredClone(json),
              events: Array.isArray(parsed.events) ? parsed.events : structuredClone(json.events),
              notifications: Array.isArray(parsed.notifications)
                ? parsed.notifications
                : structuredClone(json.notifications),
            }
          } catch {
            this._state = structuredClone(json)
          }
        } else {
          this._state = structuredClone(json)
          if (forceFetch) {
            localStorage.removeItem(STORAGE_KEY)
          }
        }

        this._recordTelemetry("GET ./data.json", 200, performance.now() - start)
        this._loadingPromise = null
        return this._state
      })()

      return this._loadingPromise
    }

    _persistState() {
      if (!this._state) return
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          events: this._state.events,
          notifications: this._state.notifications,
        })
      )
    }

    _recordTelemetry(endpoint, status, durationMs) {
      this.lastTelemetry = {
        endpoint,
        status,
        durationMs: Math.max(4, Math.round(durationMs)),
        source: DATA_URL,
        updatedAt: new Date().toISOString(),
      }
      window.dispatchEvent(
        new CustomEvent("pulseops:api-telemetry", { detail: this.lastTelemetry })
      )
    }

    getSelectedCluster() {
      return localStorage.getItem(CLUSTER_KEY) || "all"
    }

    setSelectedCluster(cluster) {
      const value = ["all", "us-east", "eu-west", "staging"].includes(cluster) ? cluster : "all"
      localStorage.setItem(CLUSTER_KEY, value)
      window.dispatchEvent(new CustomEvent("pulseops:cluster-change", { detail: { cluster: value } }))
      return value
    }

    async resetDemoData() {
      localStorage.removeItem(STORAGE_KEY)
      const state = await this._ensureLoaded(true)
      window.dispatchEvent(new CustomEvent("pulseops:data-mutated"))
      return state
    }

    async getOperator() {
      const state = await this._ensureLoaded()
      return state.operator
    }

    async getNotifications() {
      const state = await this._ensureLoaded()
      return state.notifications
    }

    async markAllNotificationsRead() {
      const start = performance.now()
      const state = await this._ensureLoaded()
      state.notifications = state.notifications.map((n) => ({ ...n, unread: false }))
      this._persistState()
      this._recordTelemetry("PATCH /api/v1/notifications/read-all", 200, performance.now() - start)
      return state.notifications
    }

    async getOverview({ cluster = "all", range = "12m" } = {}) {
      const start = performance.now()
      const state = await this._ensureLoaded()
      const kpis = state.kpisByCluster[cluster] || state.kpisByCluster.all
      const clusterObj = state.clusters.find((c) => c.id === cluster)
      const scale = clusterObj ? clusterObj.scaleFactor : 1
      const baseSeries = state.revenueSeries[range] || state.revenueSeries["12m"]

      const scaledSeries = {
        labels: baseSeries.labels,
        revenue: baseSeries.revenue.map((v) => Math.round(v * scale)),
        apiVolume: baseSeries.apiVolume.map((v) => Math.max(1, Math.round(v * scale))),
      }

      const filteredClusters =
        cluster === "all"
          ? state.clusters
          : state.clusters.filter((c) => c.id === cluster)

      const recentEvents = state.events
        .filter((ev) => cluster === "all" || ev.cluster === cluster)
        .slice(0, 6)

      this._recordTelemetry(
        `GET /api/v1/overview?cluster=${cluster}&range=${range}`,
        200,
        performance.now() - start
      )

      return {
        meta: state.meta,
        operator: state.operator,
        kpis,
        revenueSeries: scaledSeries,
        regionalTraffic: state.regionalTraffic,
        planDistribution: state.planDistribution,
        clusters: filteredClusters,
        teamActivity: state.teamActivity,
        recentEvents,
      }
    }

    async getEvents({
      cluster = "all",
      status = "all",
      type = "all",
      search = "",
      sortBy = "timestamp",
      sortDir = "desc",
      page = 1,
      pageSize = 8,
    } = {}) {
      const start = performance.now()
      const state = await this._ensureLoaded()
      const q = String(search || "").trim().toLowerCase()

      let items = state.events.filter((ev) => {
        if (cluster !== "all" && ev.cluster !== cluster) return false
        if (status !== "all" && ev.status.toLowerCase() !== status.toLowerCase()) return false
        if (type !== "all" && ev.type.toLowerCase() !== type.toLowerCase()) return false
        if (!q) return true
        return (
          ev.id.toLowerCase().includes(q) ||
          ev.tenant.toLowerCase().includes(q) ||
          ev.service.toLowerCase().includes(q) ||
          ev.owner.toLowerCase().includes(q) ||
          ev.summary.toLowerCase().includes(q)
        )
      })

      items.sort((a, b) => {
        let cmp = 0
        if (sortBy === "amountUsd" || sortBy === "latencyMs") {
          cmp = Number(a[sortBy] || 0) - Number(b[sortBy] || 0)
        } else if (sortBy === "timestamp") {
          cmp = new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
        } else {
          cmp = String(a[sortBy] || "").localeCompare(String(b[sortBy] || ""))
        }
        return sortDir === "asc" ? cmp : -cmp
      })

      const total = items.length
      const totalPages = Math.max(1, Math.ceil(total / pageSize))
      const safePage = Math.min(Math.max(1, page), totalPages)
      const offset = (safePage - 1) * pageSize
      const paged = items.slice(offset, offset + pageSize)

      const summary = {
        total,
        healthyCount: items.filter((e) =>
          ["Healthy", "Completed", "Resolved"].includes(e.status)
        ).length,
        investigatingCount: items.filter((e) =>
          ["Investigating", "Degraded"].includes(e.status)
        ).length,
        totalRevenueUsd: items.reduce((acc, e) => acc + Number(e.amountUsd || 0), 0),
      }

      this._recordTelemetry(
        `GET /api/v1/events?cluster=${cluster}&status=${status}&page=${safePage}`,
        200,
        performance.now() - start
      )

      return {
        items: paged,
        allFiltered: items,
        total,
        page: safePage,
        pageSize,
        totalPages,
        summary,
      }
    }

    async getEventById(id) {
      const state = await this._ensureLoaded()
      return state.events.find((e) => e.id === id) || null
    }

    async createEvent(input) {
      const start = performance.now()
      const state = await this._ensureLoaded()
      const maxNum = state.events.reduce((max, ev) => {
        const num = parseInt(String(ev.id).replace(/\D+/g, ""), 10)
        return Number.isFinite(num) && num > max ? num : max
      }, 4108)

      const newEvent = {
        id: `EVT-${maxNum + 1}`,
        timestamp: new Date().toISOString(),
        tenant: String(input.tenant || "").trim(),
        tier: input.tier || "Growth",
        service: input.service || "Auth Gateway",
        cluster: input.cluster || "us-east",
        type: input.type || "Deployment",
        amountUsd: Number(input.amountUsd || 0),
        latencyMs: Number(input.latencyMs || 35),
        status: input.status || "Healthy",
        owner: state.operator.name,
        ownerAvatar: state.operator.avatar,
        summary: String(input.summary || "").trim(),
        payload: {
          createdVia: "PulseOps Console UI",
          environment: input.cluster || "us-east",
          verifiedBy: state.operator.handle,
        },
      }

      state.events.unshift(newEvent)
      state.notifications.unshift({
        id: `NTF-${Date.now().toString().slice(-4)}`,
        title: `${newEvent.type}: ${newEvent.service}`,
        subtitle: `${newEvent.tenant} (${newEvent.id})`,
        timeAgo: "just now",
        cluster: newEvent.cluster,
        severity: newEvent.status === "Investigating" ? "warning" : "primary",
        icon: "bi-plus-circle",
        unread: true,
      })

      this._persistState()
      this._recordTelemetry("POST /api/v1/events", 201, performance.now() - start)
      window.dispatchEvent(new CustomEvent("pulseops:data-mutated"))
      return newEvent
    }

    async updateEventStatus(id, newStatus) {
      const start = performance.now()
      const state = await this._ensureLoaded()
      const target = state.events.find((e) => e.id === id)
      if (!target) {
        throw new Error(`Event ${id} not found`)
      }
      target.status = newStatus
      target.payload = {
        ...(target.payload || {}),
        lastUpdatedBy: state.operator.handle,
        lastStatusChange: new Date().toISOString(),
      }
      this._persistState()
      this._recordTelemetry(`PATCH /api/v1/events/${id}`, 200, performance.now() - start)
      window.dispatchEvent(new CustomEvent("pulseops:data-mutated"))
      return target
    }

    async getRawSnapshot() {
      const state = await this._ensureLoaded()
      return state
    }

    exportEventsCsv(events) {
      const headers = [
        "ID",
        "Timestamp",
        "Tenant",
        "Tier",
        "Service",
        "Cluster",
        "Type",
        "Amount_USD",
        "Latency_ms",
        "Status",
        "Owner",
        "Summary",
      ]
      const escapeCsv = (val) => `"${String(val ?? "").replaceAll('"', '""')}"`
      const rows = events.map((ev) =>
        [
          ev.id,
          ev.timestamp,
          ev.tenant,
          ev.tier,
          ev.service,
          ev.cluster,
          ev.type,
          ev.amountUsd,
          ev.latencyMs,
          ev.status,
          ev.owner,
          ev.summary,
        ]
          .map(escapeCsv)
          .join(",")
      )
      const csvContent = [headers.join(","), ...rows].join("\n")
      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" })
      const url = URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = url
      link.download = `pulseops-events-${new Date().toISOString().slice(0, 10)}.csv`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
    }
  }

  window.PulseOpsApi = new DashboardApiService()
  window.PulseOpsUtils = {
    escapeHtml,
    formatCurrency,
    formatRelativeTime,
    getStatusBadgeClass,
  }
})()
