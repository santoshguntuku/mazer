/**
 * Shared Topbar Controller
 * Synchronizes operator profile, notifications, cluster selection, global search,
 * and demo data reset across all PulseOps / Mazer pages.
 */
(() => {
  const showToast = (message, variant = "primary") => {
    const toastEl = document.getElementById("pulseops-toast")
    const bodyEl = document.getElementById("pulseops-toast-body")
    if (!toastEl || !bodyEl || typeof window.bootstrap === "undefined") return

    toastEl.className = `toast align-items-center text-bg-${variant} border-0`
    bodyEl.textContent = message
    const toast = window.bootstrap.Toast.getOrCreateInstance(toastEl, { delay: 3200 })
    toast.show()
  }

  window.PulseOpsToast = showToast

  const renderNotifications = (notifications) => {
    const listEl = document.getElementById("topbar-notifications-list")
    const badgeEl = document.getElementById("topbar-unread-count")
    if (!listEl || !badgeEl) return

    const { escapeHtml } = window.PulseOpsUtils
    const unreadCount = notifications.filter((n) => n.unread).length
    badgeEl.textContent = String(unreadCount)
    badgeEl.classList.toggle("d-none", unreadCount === 0)

    if (!notifications.length) {
      listEl.innerHTML = `<li class="dropdown-item text-muted small py-3 text-center">No alerts right now</li>`
      return
    }

    listEl.innerHTML = notifications
      .slice(0, 5)
      .map(
        (n) => `
      <li class="dropdown-item notification-item ${n.unread ? "fw-semibold" : "opacity-75"}">
        <a class="d-flex align-items-start gap-3 py-1 text-decoration-none" href="operations-audit.html">
          <div class="notification-icon bg-${escapeHtml(n.severity || "primary")} d-flex align-items-center justify-content-center flex-shrink-0">
            <i class="bi ${escapeHtml(n.icon || "bi-bell")}"></i>
          </div>
          <div class="notification-text flex-grow-1" style="white-space: normal;">
            <div class="d-flex justify-content-between gap-2">
              <p class="notification-title font-bold mb-0 small">${escapeHtml(n.title)}</p>
              <span class="text-xs text-muted">${escapeHtml(n.timeAgo)}</span>
            </div>
            <p class="notification-subtitle text-muted mb-0 text-xs">${escapeHtml(n.subtitle)}</p>
          </div>
        </a>
      </li>`
      )
      .join("")
  }

  const initTopbar = async () => {
    const api = window.PulseOpsApi
    if (!api) return

    const clusterSelect = document.getElementById("cluster-selector")
    const searchInput = document.getElementById("global-search-input")
    const markReadBtn = document.getElementById("mark-notifications-read")
    const resetBtn = document.getElementById("topbar-reset-demo-btn")

    if (clusterSelect) {
      clusterSelect.value = api.getSelectedCluster()
      clusterSelect.addEventListener("change", (e) => {
        const selected = api.setSelectedCluster(e.target.value)
        showToast(`Switched cluster scope to ${e.target.options[e.target.selectedIndex].text}`, "info")
        if (!document.getElementById("dashboard-kpis") && !document.getElementById("audit-events-tbody")) {
          // On UI reference pages, preference still persists across navigation.
          return
        }
        return selected
      })
    }

    if (searchInput) {
      const params = new URLSearchParams(window.location.search)
      if (params.has("q")) {
        searchInput.value = params.get("q") || ""
      }

      let timer = null
      searchInput.addEventListener("input", (e) => {
        clearTimeout(timer)
        const query = e.target.value
        timer = setTimeout(() => {
          window.dispatchEvent(
            new CustomEvent("pulseops:search-change", { detail: { query } })
          )
        }, 160)
      })

      searchInput.addEventListener("keydown", (e) => {
        if (
          e.key === "Enter" &&
          !document.getElementById("dashboard-events-tbody") &&
          !document.getElementById("audit-events-tbody")
        ) {
          e.preventDefault()
          const q = encodeURIComponent(searchInput.value.trim())
          window.location.href = `operations-audit.html${q ? `?q=${q}` : ""}`
        }
      })
    }

    if (markReadBtn) {
      markReadBtn.addEventListener("click", async (e) => {
        e.preventDefault()
        e.stopPropagation()
        try {
          const updated = await api.markAllNotificationsRead()
          renderNotifications(updated)
          showToast("All notifications marked as read.", "success")
        } catch (err) {
          showToast(err.message, "danger")
        }
      })
    }

    if (resetBtn) {
      resetBtn.addEventListener("click", async () => {
        try {
          await api.resetDemoData()
          const updated = await api.getNotifications()
          renderNotifications(updated)
          showToast("Restored initial data.json state.", "primary")
        } catch (err) {
          showToast(err.message, "danger")
        }
      })
    }

    try {
      const [operator, notifications] = await Promise.all([
        api.getOperator(),
        api.getNotifications(),
      ])

      const nameEl = document.getElementById("topbar-operator-name")
      const roleEl = document.getElementById("topbar-operator-role")
      const wsEl = document.getElementById("topbar-operator-workspace")
      const avatarEl = document.getElementById("topbar-operator-avatar")

      if (nameEl) nameEl.textContent = operator.name
      if (roleEl) roleEl.textContent = operator.role
      if (wsEl) wsEl.textContent = operator.workspace
      if (avatarEl && operator.avatar) avatarEl.src = operator.avatar

      renderNotifications(notifications)
    } catch (err) {
      console.error("Topbar hydration failed:", err)
    }

    window.addEventListener("pulseops:data-mutated", async () => {
      try {
        const notifications = await api.getNotifications()
        renderNotifications(notifications)
      } catch {
        // Ignore silent refresh failure
      }
    })
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initTopbar)
  } else {
    initTopbar()
  }
})()
