/**
 * PulseOps Audit & Event Ledger Controller
 * Handles multi-facet filtering, sorting, pagination, CSV export,
 * inline status mutations, and payload inspection via PulseOpsApi.
 */
(() => {
  const state = {
    search: new URLSearchParams(window.location.search).get("q") || "",
    type: "all",
    status: "all",
    sortBy: "timestamp",
    sortDir: "desc",
    page: 1,
    pageSize: 7,
    lastFiltered: [],
    selectedId: null,
  }

  const renderLedger = async () => {
    const api = window.PulseOpsApi
    if (!api) return
    const { escapeHtml, formatCurrency, formatRelativeTime, getStatusBadgeClass } =
      window.PulseOpsUtils

    const cluster = api.getSelectedCluster()
    const res = await api.getEvents({
      cluster,
      status: state.status,
      type: state.type,
      search: state.search,
      sortBy: state.sortBy,
      sortDir: state.sortDir,
      page: state.page,
      pageSize: state.pageSize,
    })

    state.lastFiltered = res.allFiltered

    document.getElementById("audit-stat-total").textContent = String(res.summary.total)
    document.getElementById("audit-stat-healthy").textContent = String(res.summary.healthyCount)
    document.getElementById("audit-stat-alerts").textContent = String(res.summary.investigatingCount)
    document.getElementById("audit-stat-revenue").textContent = formatCurrency(
      res.summary.totalRevenueUsd
    )

    const tbody = document.getElementById("audit-events-tbody")
    if (!tbody) return

    if (!res.items.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="8" class="text-center py-5 text-muted">
            <i class="bi bi-funnel fs-3 d-block mb-2"></i>
            No audit events match your current filters.
          </td>
        </tr>`
    } else {
      tbody.innerHTML = res.items
        .map((ev) => {
          const badgeClass = getStatusBadgeClass(ev.status)
          const amountLabel = ev.amountUsd > 0 ? formatCurrency(ev.amountUsd) : "—"
          return `
            <tr data-id="${escapeHtml(ev.id)}">
              <td>
                <div class="fw-bold small">${escapeHtml(ev.id)}</div>
                <div class="text-xs text-muted">${escapeHtml(formatRelativeTime(ev.timestamp))}</div>
              </td>
              <td style="max-width: 280px;">
                <div class="fw-semibold small">${escapeHtml(ev.tenant)} <span class="text-xs text-muted">(${escapeHtml(ev.tier)})</span></div>
                <div class="text-xs text-muted text-truncate">${escapeHtml(ev.summary)}</div>
              </td>
              <td>
                <div class="small fw-semibold">${escapeHtml(ev.service)}</div>
                <div class="text-xs text-muted text-uppercase">${escapeHtml(ev.cluster)}</div>
              </td>
              <td><span class="pulse-badge pulse-badge-info">${escapeHtml(ev.type)}</span></td>
              <td>
                <div class="d-flex align-items-center gap-2">
                  <div class="avatar avatar-sm">
                    <img src="${escapeHtml(ev.ownerAvatar)}" alt="${escapeHtml(ev.owner)}">
                  </div>
                  <span class="small">${escapeHtml(ev.owner)}</span>
                </div>
              </td>
              <td>
                <div class="small fw-semibold">${escapeHtml(amountLabel)}</div>
                <div class="text-xs text-muted">${ev.latencyMs} ms</div>
              </td>
              <td><span class="pulse-badge ${badgeClass}">${escapeHtml(ev.status)}</span></td>
              <td class="text-end">
                <button type="button" class="btn btn-sm btn-outline-primary inspect-row-btn" data-id="${escapeHtml(ev.id)}">
                  Inspect
                </button>
              </td>
            </tr>`
        })
        .join("")
    }

    tbody.querySelectorAll("tr[data-id]").forEach((row) => {
      row.addEventListener("click", () => openDetailModal(row.dataset.id))
    })

    const startIdx = res.total === 0 ? 0 : (res.page - 1) * res.pageSize + 1
    const endIdx = Math.min(res.total, res.page * res.pageSize)
    document.getElementById("audit-page-info").textContent =
      `Showing ${startIdx}–${endIdx} of ${res.total} records`

    renderPagination(res.page, res.totalPages)
  }

  const renderPagination = (currentPage, totalPages) => {
    const ul = document.getElementById("audit-pagination")
    if (!ul) return

    const pages = []
    pages.push(`
      <li class="page-item ${currentPage <= 1 ? "disabled" : ""}">
        <a class="page-link" href="#" data-page="${currentPage - 1}">Prev</a>
      </li>`)

    for (let p = 1; p <= totalPages; p += 1) {
      pages.push(`
        <li class="page-item ${p === currentPage ? "active" : ""}">
          <a class="page-link" href="#" data-page="${p}">${p}</a>
        </li>`)
    }

    pages.push(`
      <li class="page-item ${currentPage >= totalPages ? "disabled" : ""}">
        <a class="page-link" href="#" data-page="${currentPage + 1}">Next</a>
      </li>`)

    ul.innerHTML = pages.join("")
    ul.querySelectorAll("a[data-page]").forEach((link) => {
      link.addEventListener("click", (e) => {
        e.preventDefault()
        const target = Number(link.dataset.page)
        if (target >= 1 && target <= totalPages && target !== state.page) {
          state.page = target
          renderLedger()
        }
      })
    })
  }

  const openDetailModal = async (id) => {
    const ev = await window.PulseOpsApi.getEventById(id)
    if (!ev) return
    state.selectedId = ev.id

    const { escapeHtml, formatCurrency, getStatusBadgeClass } = window.PulseOpsUtils
    const body = document.getElementById("audit-detail-body")
    body.innerHTML = `
      <div class="d-flex justify-content-between align-items-center mb-3">
        <div>
          <h5 class="mb-0">${escapeHtml(ev.id)} &mdash; ${escapeHtml(ev.tenant)}</h5>
          <small class="text-muted">${escapeHtml(ev.service)} &middot; ${escapeHtml(ev.cluster)} &middot; ${new Date(ev.timestamp).toLocaleString()}</small>
        </div>
        <span class="pulse-badge ${getStatusBadgeClass(ev.status)}">${escapeHtml(ev.status)}</span>
      </div>
      <p>${escapeHtml(ev.summary)}</p>
      <div class="d-flex flex-wrap gap-3 mb-3 text-sm">
        <span><strong>Type:</strong> ${escapeHtml(ev.type)}</span>
        <span><strong>Owner:</strong> ${escapeHtml(ev.owner)}</span>
        <span><strong>Revenue:</strong> ${escapeHtml(formatCurrency(ev.amountUsd))}</span>
        <span><strong>Latency:</strong> ${ev.latencyMs} ms</span>
      </div>
      <pre class="json-viewer-pre">${escapeHtml(JSON.stringify(ev.payload || {}, null, 2))}</pre>`

    window.bootstrap?.Modal.getOrCreateInstance(
      document.getElementById("auditDetailModal")
    ).show()
  }

  const init = () => {
    const searchInput = document.getElementById("audit-search-input")
    if (searchInput && state.search) {
      searchInput.value = state.search
    }

    let debounce = null
    searchInput?.addEventListener("input", (e) => {
      clearTimeout(debounce)
      debounce = setTimeout(() => {
        state.search = e.target.value
        state.page = 1
        renderLedger()
      }, 160)
    })

    document.getElementById("audit-filter-type")?.addEventListener("change", (e) => {
      state.type = e.target.value
      state.page = 1
      renderLedger()
    })

    document.getElementById("audit-filter-status")?.addEventListener("change", (e) => {
      state.status = e.target.value
      state.page = 1
      renderLedger()
    })

    document.getElementById("audit-sort-select")?.addEventListener("change", (e) => {
      const [sortBy, sortDir] = e.target.value.split(":")
      state.sortBy = sortBy
      state.sortDir = sortDir
      state.page = 1
      renderLedger()
    })

    document.getElementById("audit-clear-filters")?.addEventListener("click", () => {
      state.search = ""
      state.type = "all"
      state.status = "all"
      state.sortBy = "timestamp"
      state.sortDir = "desc"
      state.page = 1
      if (searchInput) searchInput.value = ""
      document.getElementById("audit-filter-type").value = "all"
      document.getElementById("audit-filter-status").value = "all"
      document.getElementById("audit-sort-select").value = "timestamp:desc"
      renderLedger()
    })

    document.getElementById("audit-export-csv")?.addEventListener("click", () => {
      window.PulseOpsApi.exportEventsCsv(state.lastFiltered)
      window.PulseOpsToast?.(`Exported ${state.lastFiltered.length} records to CSV`, "success")
    })

    document.getElementById("audit-resolve-btn")?.addEventListener("click", async () => {
      if (!state.selectedId) return
      await window.PulseOpsApi.updateEventStatus(state.selectedId, "Resolved")
      await openDetailModal(state.selectedId)
      window.PulseOpsToast?.(`${state.selectedId} marked Resolved`, "success")
    })

    document.getElementById("audit-flag-btn")?.addEventListener("click", async () => {
      if (!state.selectedId) return
      await window.PulseOpsApi.updateEventStatus(state.selectedId, "Investigating")
      await openDetailModal(state.selectedId)
      window.PulseOpsToast?.(`${state.selectedId} flagged Investigating`, "warning")
    })

    const createForm = document.getElementById("audit-create-form")
    createForm?.addEventListener("submit", async (e) => {
      e.preventDefault()
      if (!createForm.checkValidity()) {
        createForm.classList.add("was-validated")
        return
      }
      const created = await window.PulseOpsApi.createEvent({
        tenant: document.getElementById("audit-ev-tenant").value,
        service: document.getElementById("audit-ev-service").value,
        cluster: document.getElementById("audit-ev-cluster").value,
        type: document.getElementById("audit-ev-type").value,
        status: document.getElementById("audit-ev-status").value,
        amountUsd: document.getElementById("audit-ev-amount").value,
        latencyMs: document.getElementById("audit-ev-latency").value,
        summary: document.getElementById("audit-ev-summary").value,
      })
      createForm.reset()
      createForm.classList.remove("was-validated")
      window.bootstrap?.Modal.getInstance(
        document.getElementById("auditCreateModal")
      )?.hide()
      window.PulseOpsToast?.(`Created ${created.id}`, "success")
    })

    window.addEventListener("pulseops:cluster-change", () => {
      state.page = 1
      renderLedger()
    })
    window.addEventListener("pulseops:data-mutated", renderLedger)
    window.addEventListener("pulseops:search-change", (e) => {
      state.search = e.detail?.query || ""
      if (searchInput) searchInput.value = state.search
      state.page = 1
      renderLedger()
    })

    renderLedger()
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init)
  } else {
    init()
  }
})()
