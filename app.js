/**
 * Timetable System — Tab navigation, entity modules, Timetables & Chat
 */

(function () {
  "use strict";

  /* ========== Tab navigation ========== */

  const tabButtons = document.querySelectorAll(".tab-btn");
  const tabPanels = document.querySelectorAll(".tab-panel");

  function switchTab(tabId) {
    tabButtons.forEach(function (btn) {
      const isActive = btn.getAttribute("data-tab") === tabId;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-selected", isActive ? "true" : "false");
    });

    tabPanels.forEach(function (panel) {
      const panelId = "panel-" + tabId;
      const isActive = panel.id === panelId;
      panel.classList.toggle("active", isActive);
      if (isActive) {
        panel.removeAttribute("hidden");
      } else {
        panel.setAttribute("hidden", "");
      }
    });
  }

  tabButtons.forEach(function (button) {
    button.addEventListener("click", function () {
      const tabId = button.getAttribute("data-tab");
      if (tabId) {
        switchTab(tabId);
      }
    });
  });

  const tabNav = document.querySelector(".tab-nav");
  if (tabNav) {
    tabNav.addEventListener("keydown", function (event) {
      const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
      if (keys.indexOf(event.key) === -1) {
        return;
      }

      const buttons = Array.from(tabButtons);
      const currentIndex = buttons.findIndex(function (b) {
        return b.classList.contains("active");
      });
      if (currentIndex === -1) {
        return;
      }

      let nextIndex = currentIndex;
      if (event.key === "ArrowRight") {
        nextIndex = (currentIndex + 1) % buttons.length;
      } else if (event.key === "ArrowLeft") {
        nextIndex = (currentIndex - 1 + buttons.length) % buttons.length;
      } else if (event.key === "Home") {
        nextIndex = 0;
      } else if (event.key === "End") {
        nextIndex = buttons.length - 1;
      }

      event.preventDefault();
      const nextBtn = buttons[nextIndex];
      nextBtn.focus();
      const tabId = nextBtn.getAttribute("data-tab");
      if (tabId) {
        switchTab(tabId);
      }
    });
  }

  /* ========== Shared utilities ========== */

  function showToast(message, type) {
    const existing = document.querySelector(".toast");
    if (existing) {
      existing.remove();
    }
    const el = document.createElement("div");
    el.className = "toast toast--" + (type || "success");
    el.textContent = message;
    el.setAttribute("role", "status");
    document.body.appendChild(el);
    setTimeout(function () {
      el.remove();
    }, 3200);
  }

  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str == null ? "" : String(str);
    return div.innerHTML;
  }

  function generateId(prefix) {
    return (prefix || "id") + "_" + Date.now() + "_" + Math.random().toString(36).slice(2, 9);
  }

  function csvEscape(value) {
    const s = String(value == null ? "" : value);
    if (/[",\n\r]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function parseCsvLine(line) {
    const fields = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"') {
          if (line[i + 1] === '"') {
            current += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          current += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        fields.push(current);
        current = "";
      } else {
        current += ch;
      }
    }
    fields.push(current);
    return fields;
  }

  function downloadCsv(filename, csvText) {
    const blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  /** Notify other tabs to reload data from localStorage after chat updates. */
  function notifyDataUpdated(entity) {
    document.dispatchEvent(
      new CustomEvent("timetable:updated", { detail: { entity: entity || "all" } })
    );
  }

  function bindCsvImport(inputEl, onText) {
    if (!inputEl) {
      return;
    }
    inputEl.addEventListener("change", function (event) {
      const file = event.target.files && event.target.files[0];
      if (!file) {
        return;
      }
      const reader = new FileReader();
      reader.onload = function () {
        onText(reader.result || "");
        inputEl.value = "";
      };
      reader.onerror = function () {
        showToast("Could not read the file.", "error");
      };
      reader.readAsText(file);
    });
  }

  /* ========== Teachers module ========== */

  const STORAGE_KEY = "timetable_teachers";
  const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];
  const DAY_START = 9 * 60;
  const DAY_END = 17 * 60 + 30;
  const SLOT_MINUTES = 30;

  let teachers = [];
  let editingTeacherId = null;

  const teacherForm = document.getElementById("teacher-form");
  const teacherNameInput = document.getElementById("teacher-name");
  const teacherSubjectsInput = document.getElementById("teacher-subjects");
  const gridHead = document.getElementById("availability-grid-head");
  const gridBody = document.getElementById("availability-grid-body");
  const teacherListBody = document.getElementById("teacher-list-body");
  const teacherListWrap = document.getElementById("teacher-list-wrap");
  const teacherListEmpty = document.getElementById("teacher-list-empty");
  const teacherCount = document.getElementById("teacher-count");
  const formTitle = document.getElementById("teacher-form-title");
  const formSubmitBtn = document.getElementById("teacher-form-submit");
  const formCancelBtn = document.getElementById("teacher-form-cancel");
  const csvExportBtn = document.getElementById("teacher-csv-export");
  const csvImportInput = document.getElementById("teacher-csv-import");
  const selectAllBtn = document.getElementById("availability-select-all");
  const clearAllBtn = document.getElementById("availability-clear-all");

  /**
   * Build list of time slot labels from 9:00 to 17:00 (30 min each, last ends 17:30).
   * @returns {string[]}
   */
  function getTimeSlots() {
    const slots = [];
    for (let m = DAY_START; m < DAY_END; m += SLOT_MINUTES) {
      const h = Math.floor(m / 60);
      const min = m % 60;
      slots.push(
        String(h).padStart(2, "0") + ":" + String(min).padStart(2, "0")
      );
    }
    return slots;
  }

  const TIME_SLOTS = getTimeSlots();

  /**
   * Slot key used in storage: e.g. "Mon-09:00"
   * @param {string} day
   * @param {string} time
   * @returns {string}
   */
  function slotKey(day, time) {
    return day + "-" + time;
  }

  /**
   * Render the Mon–Fri availability tick table.
   */
  function renderAvailabilityGrid(selectedSlots) {
    if (!gridHead || !gridBody) {
      return;
    }

    const selected = selectedSlots || {};
    let headHtml = "<tr><th class=\"time-col\">Time</th>";
    DAYS.forEach(function (day) {
      headHtml += "<th scope=\"col\">" + day + "</th>";
    });
    headHtml += "</tr>";
    gridHead.innerHTML = headHtml;

    let bodyHtml = "";
    TIME_SLOTS.forEach(function (time) {
      bodyHtml += "<tr><th scope=\"row\" class=\"time-col\">" + time + "</th>";
      DAYS.forEach(function (day) {
        const key = slotKey(day, time);
        const isOn = !!selected[key];
        bodyHtml +=
          "<td class=\"slot-cell" +
          (isOn ? " selected" : "") +
          "\" role=\"checkbox\" aria-checked=\"" +
          isOn +
          "\" tabindex=\"0\" data-day=\"" +
          day +
          "\" data-time=\"" +
          time +
          "\" title=\"" +
          day +
          " " +
          time +
          "\"></td>";
      });
      bodyHtml += "</tr>";
    });
    gridBody.innerHTML = bodyHtml;
  }

  /**
   * Read currently ticked slots from the grid.
   * @returns {Record<string, boolean>}
   */
  function getSelectedAvailabilityFromGrid() {
    const result = {};
    document.querySelectorAll(".availability-grid .slot-cell.selected").forEach(function (cell) {
      const day = cell.getAttribute("data-day");
      const time = cell.getAttribute("data-time");
      if (day && time) {
        result[slotKey(day, time)] = true;
      }
    });
    return result;
  }

  /**
   * Set all grid cells on or off.
   * @param {boolean} selected
   */
  function setAllAvailabilityCells(selected) {
    document.querySelectorAll(".availability-grid .slot-cell").forEach(function (cell) {
      cell.classList.toggle("selected", selected);
      cell.setAttribute("aria-checked", selected ? "true" : "false");
    });
  }

  /**
   * Parse subjects string into trimmed array.
   * @param {string} raw
   * @returns {string[]}
   */
  function parseSubjects(raw) {
    return raw
      .split(/[,;]/)
      .map(function (s) {
        return s.trim();
      })
      .filter(Boolean);
  }

  /**
   * Convert availability object to sorted slot id list.
   * @param {Record<string, boolean>} availability
   * @returns {string[]}
   */
  function availabilityToList(availability) {
    return Object.keys(availability || {})
      .filter(function (k) {
        return availability[k];
      })
      .sort();
  }

  function loadTeachers() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      teachers = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(teachers)) {
        teachers = [];
      }
    } catch (e) {
      teachers = [];
    }
  }

  function saveTeachers() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(teachers));
  }

  function resetTeacherForm() {
    editingTeacherId = null;
    if (teacherForm) {
      teacherForm.reset();
    }
    renderAvailabilityGrid({});
    if (formTitle) {
      formTitle.textContent = "Add New Teacher";
    }
    if (formSubmitBtn) {
      formSubmitBtn.textContent = "Add Teacher";
    }
    if (formCancelBtn) {
      formCancelBtn.classList.add("hidden");
    }
  }

  function renderTeacherList() {
    if (!teacherListBody || !teacherCount) {
      return;
    }

    teacherCount.textContent = String(teachers.length);

    if (teachers.length === 0) {
      teacherListEmpty.classList.remove("hidden");
      teacherListWrap.classList.add("hidden");
      teacherListBody.innerHTML = "";
      return;
    }

    teacherListEmpty.classList.add("hidden");
    teacherListWrap.classList.remove("hidden");

    teacherListBody.innerHTML = teachers
      .map(function (t) {
        const slots = availabilityToList(t.availability);
        const slotSummary =
          slots.length > 0
            ? slots.length + " slot(s)"
            : "None";
        const subjectsText = (t.subjects || []).join(", ");
        return (
          "<tr data-id=\"" +
          t.id +
          "\">" +
          "<td>" +
          escapeHtml(t.name) +
          "</td>" +
          "<td>" +
          escapeHtml(subjectsText) +
          "</td>" +
          "<td>" +
          escapeHtml(slotSummary) +
          "</td>" +
          "<td class=\"actions-cell\">" +
          "<button type=\"button\" class=\"btn btn-ghost btn-sm btn-edit-teacher\" data-id=\"" +
          t.id +
          "\">Edit</button> " +
          "<button type=\"button\" class=\"btn btn-danger btn-sm btn-delete-teacher\" data-id=\"" +
          t.id +
          "\">Delete</button>" +
          "</td>" +
          "</tr>"
        );
      })
      .join("");
  }

  function startEditTeacher(id) {
    const teacher = teachers.find(function (t) {
      return t.id === id;
    });
    if (!teacher) {
      return;
    }
    editingTeacherId = id;
    teacherNameInput.value = teacher.name;
    teacherSubjectsInput.value = (teacher.subjects || []).join(", ");
    renderAvailabilityGrid(teacher.availability || {});
    formTitle.textContent = "Edit Teacher";
    formSubmitBtn.textContent = "Save Changes";
    formCancelBtn.classList.remove("hidden");
    teacherNameInput.focus();
  }

  function deleteTeacher(id) {
    teachers = teachers.filter(function (t) {
      return t.id !== id;
    });
    saveTeachers();
    renderTeacherList();
    if (editingTeacherId === id) {
      resetTeacherForm();
    }
    showToast("Teacher removed.", "success");
  }

  /**
   * Validate form and return teacher payload or null.
   */
  function getTeacherFromForm() {
    const name = (teacherNameInput.value || "").trim();
    const subjects = parseSubjects(teacherSubjectsInput.value || "");
    const availability = getSelectedAvailabilityFromGrid();
    const slotList = availabilityToList(availability);

    if (!name) {
      showToast("Please enter a teacher name.", "error");
      teacherNameInput.focus();
      return null;
    }
    if (subjects.length === 0) {
      showToast("Please enter at least one subject.", "error");
      teacherSubjectsInput.focus();
      return null;
    }
    if (slotList.length === 0) {
      showToast("Please select at least one available time slot.", "error");
      return null;
    }

    return { name: name, subjects: subjects, availability: availability };
  }

  function handleTeacherFormSubmit(event) {
    event.preventDefault();
    const payload = getTeacherFromForm();
    if (!payload) {
      return;
    }

    if (editingTeacherId) {
      const idx = teachers.findIndex(function (t) {
        return t.id === editingTeacherId;
      });
      if (idx !== -1) {
        teachers[idx] = Object.assign({}, teachers[idx], payload);
      }
      saveTeachers();
      renderTeacherList();
      resetTeacherForm();
      showToast("Teacher updated.", "success");
    } else {
      teachers.push({
        id: generateId("t"),
        name: payload.name,
        subjects: payload.subjects,
        availability: payload.availability,
      });
      saveTeachers();
      renderTeacherList();
      resetTeacherForm();
      showToast("Teacher added.", "success");
    }
  }

  /* ----- Teachers CSV export / import ----- */

  function exportTeachersCsv() {
    const header = ["Teacher Name", "Subjects", "Availability"];
    const rows = [header.join(",")];

    teachers.forEach(function (t) {
      const subjectsStr = (t.subjects || []).join("; ");
      const availStr = availabilityToList(t.availability).join(";");
      rows.push(
        csvEscape(t.name) +
          "," +
          csvEscape(subjectsStr) +
          "," +
          csvEscape(availStr)
      );
    });

    downloadCsv("teachers.csv", rows.join("\r\n"));
    showToast("CSV downloaded.", "success");
  }

  /**
   * Parse availability string from CSV (Mon-09:00;Tue-14:30).
   * @param {string} raw
   * @returns {Record<string, boolean>}
   */
  function parseAvailabilityString(raw) {
    const availability = {};
    (raw || "")
      .split(/[;|]/)
      .map(function (s) {
        return s.trim();
      })
      .filter(Boolean)
      .forEach(function (token) {
        const match = token.match(/^(Mon|Tue|Wed|Thu|Fri)-(\d{1,2}:\d{2})$/i);
        if (match) {
          const day = match[1].charAt(0).toUpperCase() + match[1].slice(1).toLowerCase();
          const parts = match[2].split(":");
          const time =
            String(parseInt(parts[0], 10)).padStart(2, "0") +
            ":" +
            String(parseInt(parts[1], 10)).padStart(2, "0");
          if (DAYS.indexOf(day) !== -1 && TIME_SLOTS.indexOf(time) !== -1) {
            availability[slotKey(day, time)] = true;
          }
        }
      });
    return availability;
  }

  function importTeachersFromCsv(text) {
    const lines = text.split(/\r?\n/).filter(function (l) {
      return l.trim();
    });
    if (lines.length === 0) {
      showToast("CSV file is empty.", "error");
      return;
    }

    let startIndex = 0;
    const firstFields = parseCsvLine(lines[0]);
    const col0 = (firstFields[0] || "").toLowerCase();
    if (col0.indexOf("teacher") !== -1 || col0 === "name") {
      startIndex = 1;
    }

    let imported = 0;
    let skipped = 0;

    for (let i = startIndex; i < lines.length; i++) {
      const fields = parseCsvLine(lines[i]);
      if (fields.length < 3) {
        skipped++;
        continue;
      }
      const name = (fields[0] || "").trim();
      const subjects = parseSubjects((fields[1] || "").replace(/;/g, ","));
      const availability = parseAvailabilityString(fields[2]);

      if (!name || subjects.length === 0 || availabilityToList(availability).length === 0) {
        skipped++;
        continue;
      }

      teachers.push({
        id: generateId("t"),
        name: name,
        subjects: subjects,
        availability: availability,
      });
      imported++;
    }

    saveTeachers();
    renderTeacherList();
    showToast(
      "Imported " + imported + " teacher(s)" + (skipped ? ", skipped " + skipped + " row(s)." : "."),
      imported ? "success" : "error"
    );
  }

  function initTeachersModule() {
    if (!teacherForm) {
      return;
    }

    loadTeachers();
    renderAvailabilityGrid({});
    renderTeacherList();

    teacherForm.addEventListener("submit", handleTeacherFormSubmit);

    if (formCancelBtn) {
      formCancelBtn.addEventListener("click", resetTeacherForm);
    }

    if (selectAllBtn) {
      selectAllBtn.addEventListener("click", function () {
        setAllAvailabilityCells(true);
      });
    }

    if (clearAllBtn) {
      clearAllBtn.addEventListener("click", function () {
        setAllAvailabilityCells(false);
      });
    }

    if (gridBody) {
      gridBody.addEventListener("click", function (event) {
        const cell = event.target.closest(".slot-cell");
        if (!cell) {
          return;
        }
        const on = !cell.classList.contains("selected");
        cell.classList.toggle("selected", on);
        cell.setAttribute("aria-checked", on ? "true" : "false");
      });

      gridBody.addEventListener("keydown", function (event) {
        const cell = event.target.closest(".slot-cell");
        if (!cell || (event.key !== " " && event.key !== "Enter")) {
          return;
        }
        event.preventDefault();
        const on = !cell.classList.contains("selected");
        cell.classList.toggle("selected", on);
        cell.setAttribute("aria-checked", on ? "true" : "false");
      });
    }

    if (teacherListBody) {
      teacherListBody.addEventListener("click", function (event) {
        const editBtn = event.target.closest(".btn-edit-teacher");
        const delBtn = event.target.closest(".btn-delete-teacher");
        if (editBtn) {
          startEditTeacher(editBtn.getAttribute("data-id"));
        } else if (delBtn) {
          const id = delBtn.getAttribute("data-id");
          if (id && confirm("Delete this teacher?")) {
            deleteTeacher(id);
          }
        }
      });
    }

    if (csvExportBtn) {
      csvExportBtn.addEventListener("click", exportTeachersCsv);
    }

    bindCsvImport(csvImportInput, importTeachersFromCsv);

    document.addEventListener("timetable:updated", function (event) {
      const entity = event.detail && event.detail.entity;
      if (entity === "teachers" || entity === "all") {
        loadTeachers();
        renderTeacherList();
        if (!editingTeacherId) {
          renderAvailabilityGrid({});
        }
      }
    });
  }

  /* ========== Classrooms module ========== */

  const CLASSROOM_STORAGE_KEY = "timetable_classrooms";

  let classrooms = [];
  let editingClassroomId = null;

  const classroomForm = document.getElementById("classroom-form");
  const classroomNameInput = document.getElementById("classroom-name");
  const classroomCapacityInput = document.getElementById("classroom-capacity");
  const classroomListBody = document.getElementById("classroom-list-body");
  const classroomListWrap = document.getElementById("classroom-list-wrap");
  const classroomListEmpty = document.getElementById("classroom-list-empty");
  const classroomCount = document.getElementById("classroom-count");
  const classroomFormTitle = document.getElementById("classroom-form-title");
  const classroomFormSubmitBtn = document.getElementById("classroom-form-submit");
  const classroomFormCancelBtn = document.getElementById("classroom-form-cancel");
  const classroomCsvExportBtn = document.getElementById("classroom-csv-export");
  const classroomCsvImportInput = document.getElementById("classroom-csv-import");

  function loadClassrooms() {
    try {
      const raw = localStorage.getItem(CLASSROOM_STORAGE_KEY);
      classrooms = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(classrooms)) {
        classrooms = [];
      }
    } catch (e) {
      classrooms = [];
    }
  }

  function saveClassrooms() {
    localStorage.setItem(CLASSROOM_STORAGE_KEY, JSON.stringify(classrooms));
  }

  function resetClassroomForm() {
    editingClassroomId = null;
    if (classroomForm) {
      classroomForm.reset();
    }
    if (classroomFormTitle) {
      classroomFormTitle.textContent = "Add New Classroom";
    }
    if (classroomFormSubmitBtn) {
      classroomFormSubmitBtn.textContent = "Add Classroom";
    }
    if (classroomFormCancelBtn) {
      classroomFormCancelBtn.classList.add("hidden");
    }
  }

  function renderClassroomList() {
    if (!classroomListBody || !classroomCount) {
      return;
    }

    classroomCount.textContent = String(classrooms.length);

    if (classrooms.length === 0) {
      classroomListEmpty.classList.remove("hidden");
      classroomListWrap.classList.add("hidden");
      classroomListBody.innerHTML = "";
      return;
    }

    classroomListEmpty.classList.add("hidden");
    classroomListWrap.classList.remove("hidden");

    classroomListBody.innerHTML = classrooms
      .map(function (c) {
        return (
          "<tr data-id=\"" +
          c.id +
          "\">" +
          "<td>" +
          escapeHtml(c.name) +
          "</td>" +
          "<td>" +
          escapeHtml(String(c.capacity)) +
          "</td>" +
          "<td class=\"actions-cell\">" +
          "<button type=\"button\" class=\"btn btn-ghost btn-sm btn-edit-classroom\" data-id=\"" +
          c.id +
          "\">Edit</button> " +
          "<button type=\"button\" class=\"btn btn-danger btn-sm btn-delete-classroom\" data-id=\"" +
          c.id +
          "\">Delete</button>" +
          "</td>" +
          "</tr>"
        );
      })
      .join("");
  }

  function startEditClassroom(id) {
    const room = classrooms.find(function (c) {
      return c.id === id;
    });
    if (!room) {
      return;
    }
    editingClassroomId = id;
    classroomNameInput.value = room.name;
    classroomCapacityInput.value = String(room.capacity);
    classroomFormTitle.textContent = "Edit Classroom";
    classroomFormSubmitBtn.textContent = "Save Changes";
    classroomFormCancelBtn.classList.remove("hidden");
    classroomNameInput.focus();
  }

  function deleteClassroom(id) {
    classrooms = classrooms.filter(function (c) {
      return c.id !== id;
    });
    saveClassrooms();
    renderClassroomList();
    if (editingClassroomId === id) {
      resetClassroomForm();
    }
    showToast("Classroom removed.", "success");
  }

  function getClassroomFromForm() {
    const name = (classroomNameInput.value || "").trim();
    const capacityRaw = classroomCapacityInput.value;
    const capacity = parseInt(capacityRaw, 10);

    if (!name) {
      showToast("Please enter a classroom name.", "error");
      classroomNameInput.focus();
      return null;
    }
    if (!capacityRaw || isNaN(capacity) || capacity < 1) {
      showToast("Please enter a valid capacity (1 or more students).", "error");
      classroomCapacityInput.focus();
      return null;
    }

    return { name: name, capacity: capacity };
  }

  function handleClassroomFormSubmit(event) {
    event.preventDefault();
    const payload = getClassroomFromForm();
    if (!payload) {
      return;
    }

    if (editingClassroomId) {
      const idx = classrooms.findIndex(function (c) {
        return c.id === editingClassroomId;
      });
      if (idx !== -1) {
        classrooms[idx] = Object.assign({}, classrooms[idx], payload);
      }
      saveClassrooms();
      renderClassroomList();
      resetClassroomForm();
      showToast("Classroom updated.", "success");
    } else {
      classrooms.push({
        id: generateId("c"),
        name: payload.name,
        capacity: payload.capacity,
      });
      saveClassrooms();
      renderClassroomList();
      resetClassroomForm();
      showToast("Classroom added.", "success");
    }
  }

  function exportClassroomsCsv() {
    const rows = ["Classroom Name,Capacity"];
    classrooms.forEach(function (c) {
      rows.push(csvEscape(c.name) + "," + csvEscape(String(c.capacity)));
    });
    downloadCsv("classrooms.csv", rows.join("\r\n"));
    showToast("CSV downloaded.", "success");
  }

  function importClassroomsFromCsv(text) {
    const lines = text.split(/\r?\n/).filter(function (l) {
      return l.trim();
    });
    if (lines.length === 0) {
      showToast("CSV file is empty.", "error");
      return;
    }

    let startIndex = 0;
    const firstFields = parseCsvLine(lines[0]);
    const col0 = (firstFields[0] || "").toLowerCase();
    if (col0.indexOf("classroom") !== -1 || col0 === "name") {
      startIndex = 1;
    }

    let imported = 0;
    let skipped = 0;

    for (let i = startIndex; i < lines.length; i++) {
      const fields = parseCsvLine(lines[i]);
      if (fields.length < 2) {
        skipped++;
        continue;
      }
      const name = (fields[0] || "").trim();
      const capacity = parseInt((fields[1] || "").trim(), 10);

      if (!name || isNaN(capacity) || capacity < 1) {
        skipped++;
        continue;
      }

      classrooms.push({
        id: generateId("c"),
        name: name,
        capacity: capacity,
      });
      imported++;
    }

    saveClassrooms();
    renderClassroomList();
    showToast(
      "Imported " + imported + " classroom(s)" + (skipped ? ", skipped " + skipped + " row(s)." : "."),
      imported ? "success" : "error"
    );
  }

  function initClassroomsModule() {
    if (!classroomForm) {
      return;
    }

    loadClassrooms();
    renderClassroomList();

    classroomForm.addEventListener("submit", handleClassroomFormSubmit);

    if (classroomFormCancelBtn) {
      classroomFormCancelBtn.addEventListener("click", resetClassroomForm);
    }

    if (classroomListBody) {
      classroomListBody.addEventListener("click", function (event) {
        const editBtn = event.target.closest(".btn-edit-classroom");
        const delBtn = event.target.closest(".btn-delete-classroom");
        if (editBtn) {
          startEditClassroom(editBtn.getAttribute("data-id"));
        } else if (delBtn) {
          const id = delBtn.getAttribute("data-id");
          if (id && confirm("Delete this classroom?")) {
            deleteClassroom(id);
          }
        }
      });
    }

    if (classroomCsvExportBtn) {
      classroomCsvExportBtn.addEventListener("click", exportClassroomsCsv);
    }

    bindCsvImport(classroomCsvImportInput, importClassroomsFromCsv);

    document.addEventListener("timetable:updated", function (event) {
      const entity = event.detail && event.detail.entity;
      if (entity === "classrooms" || entity === "all") {
        loadClassrooms();
        renderClassroomList();
        if (!editingClassroomId) {
          resetClassroomForm();
        }
      }
    });
  }

  /* ========== Subjects module ========== */

  const SUBJECT_STORAGE_KEY = "timetable_subjects";

  let subjects = [];
  let editingSubjectId = null;

  const subjectForm = document.getElementById("subject-form");
  const subjectNameInput = document.getElementById("subject-name");
  const subjectLessonsInput = document.getElementById("subject-lessons");
  const subjectHoursInput = document.getElementById("subject-hours");
  const subjectListBody = document.getElementById("subject-list-body");
  const subjectListWrap = document.getElementById("subject-list-wrap");
  const subjectListEmpty = document.getElementById("subject-list-empty");
  const subjectCount = document.getElementById("subject-count");
  const subjectFormTitle = document.getElementById("subject-form-title");
  const subjectFormSubmitBtn = document.getElementById("subject-form-submit");
  const subjectFormCancelBtn = document.getElementById("subject-form-cancel");
  const subjectCsvExportBtn = document.getElementById("subject-csv-export");
  const subjectCsvImportInput = document.getElementById("subject-csv-import");

  function loadSubjects() {
    try {
      const raw = localStorage.getItem(SUBJECT_STORAGE_KEY);
      subjects = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(subjects)) {
        subjects = [];
      }
    } catch (e) {
      subjects = [];
    }
  }

  function saveSubjects() {
    localStorage.setItem(SUBJECT_STORAGE_KEY, JSON.stringify(subjects));
  }

  function resetSubjectForm() {
    editingSubjectId = null;
    if (subjectForm) {
      subjectForm.reset();
    }
    if (subjectFormTitle) {
      subjectFormTitle.textContent = "Add New Subject";
    }
    if (subjectFormSubmitBtn) {
      subjectFormSubmitBtn.textContent = "Add Subject";
    }
    if (subjectFormCancelBtn) {
      subjectFormCancelBtn.classList.add("hidden");
    }
  }

  function renderSubjectList() {
    if (!subjectListBody || !subjectCount) {
      return;
    }

    subjectCount.textContent = String(subjects.length);

    if (subjects.length === 0) {
      subjectListEmpty.classList.remove("hidden");
      subjectListWrap.classList.add("hidden");
      subjectListBody.innerHTML = "";
      return;
    }

    subjectListEmpty.classList.add("hidden");
    subjectListWrap.classList.remove("hidden");

    subjectListBody.innerHTML = subjects
      .map(function (s) {
        return (
          "<tr data-id=\"" +
          s.id +
          "\">" +
          "<td>" +
          escapeHtml(s.name) +
          "</td>" +
          "<td>" +
          escapeHtml(String(s.lessonsPerWeek)) +
          "</td>" +
          "<td>" +
          escapeHtml(String(s.hoursPerLesson)) +
          "</td>" +
          "<td class=\"actions-cell\">" +
          "<button type=\"button\" class=\"btn btn-ghost btn-sm btn-edit-subject\" data-id=\"" +
          s.id +
          "\">Edit</button> " +
          "<button type=\"button\" class=\"btn btn-danger btn-sm btn-delete-subject\" data-id=\"" +
          s.id +
          "\">Delete</button>" +
          "</td>" +
          "</tr>"
        );
      })
      .join("");
  }

  function startEditSubject(id) {
    const subject = subjects.find(function (s) {
      return s.id === id;
    });
    if (!subject) {
      return;
    }
    editingSubjectId = id;
    subjectNameInput.value = subject.name;
    subjectLessonsInput.value = String(subject.lessonsPerWeek);
    subjectHoursInput.value = String(subject.hoursPerLesson);
    subjectFormTitle.textContent = "Edit Subject";
    subjectFormSubmitBtn.textContent = "Save Changes";
    subjectFormCancelBtn.classList.remove("hidden");
    subjectNameInput.focus();
  }

  function deleteSubject(id) {
    subjects = subjects.filter(function (s) {
      return s.id !== id;
    });
    saveSubjects();
    renderSubjectList();
    if (editingSubjectId === id) {
      resetSubjectForm();
    }
    showToast("Subject removed.", "success");
  }

  /**
   * Parse hours per lesson (allows decimals like 1.5).
   * @param {string} raw
   * @returns {number|null}
   */
  function parseHoursPerLesson(raw) {
    const value = parseFloat(String(raw).trim());
    if (isNaN(value) || value <= 0) {
      return null;
    }
    return value;
  }

  function getSubjectFromForm() {
    const name = (subjectNameInput.value || "").trim();
    const lessonsRaw = subjectLessonsInput.value;
    const lessonsPerWeek = parseInt(lessonsRaw, 10);
    const hoursPerLesson = parseHoursPerLesson(subjectHoursInput.value);

    if (!name) {
      showToast("Please enter a subject name.", "error");
      subjectNameInput.focus();
      return null;
    }
    if (!lessonsRaw || isNaN(lessonsPerWeek) || lessonsPerWeek < 1) {
      showToast("Please enter a valid lesson per week (1 or more).", "error");
      subjectLessonsInput.focus();
      return null;
    }
    if (hoursPerLesson === null) {
      showToast("Please enter a valid hours per lesson (greater than 0).", "error");
      subjectHoursInput.focus();
      return null;
    }

    return {
      name: name,
      lessonsPerWeek: lessonsPerWeek,
      hoursPerLesson: hoursPerLesson,
    };
  }

  function handleSubjectFormSubmit(event) {
    event.preventDefault();
    const payload = getSubjectFromForm();
    if (!payload) {
      return;
    }

    if (editingSubjectId) {
      const idx = subjects.findIndex(function (s) {
        return s.id === editingSubjectId;
      });
      if (idx !== -1) {
        subjects[idx] = Object.assign({}, subjects[idx], payload);
      }
      saveSubjects();
      renderSubjectList();
      resetSubjectForm();
      showToast("Subject updated.", "success");
    } else {
      subjects.push({
        id: generateId("s"),
        name: payload.name,
        lessonsPerWeek: payload.lessonsPerWeek,
        hoursPerLesson: payload.hoursPerLesson,
      });
      saveSubjects();
      renderSubjectList();
      resetSubjectForm();
      showToast("Subject added.", "success");
    }
  }

  function exportSubjectsCsv() {
    const rows = ["Subject Name,Lesson Per Week,Hours Per Lesson"];
    subjects.forEach(function (s) {
      rows.push(
        csvEscape(s.name) +
          "," +
          csvEscape(String(s.lessonsPerWeek)) +
          "," +
          csvEscape(String(s.hoursPerLesson))
      );
    });
    downloadCsv("subjects.csv", rows.join("\r\n"));
    showToast("CSV downloaded.", "success");
  }

  function importSubjectsFromCsv(text) {
    const lines = text.split(/\r?\n/).filter(function (l) {
      return l.trim();
    });
    if (lines.length === 0) {
      showToast("CSV file is empty.", "error");
      return;
    }

    let startIndex = 0;
    const firstFields = parseCsvLine(lines[0]);
    const col0 = (firstFields[0] || "").toLowerCase();
    if (col0.indexOf("subject") !== -1 || col0 === "name") {
      startIndex = 1;
    }

    let imported = 0;
    let skipped = 0;

    for (let i = startIndex; i < lines.length; i++) {
      const fields = parseCsvLine(lines[i]);
      if (fields.length < 3) {
        skipped++;
        continue;
      }
      const name = (fields[0] || "").trim();
      const lessonsPerWeek = parseInt((fields[1] || "").trim(), 10);
      const hoursPerLesson = parseHoursPerLesson(fields[2]);

      if (!name || isNaN(lessonsPerWeek) || lessonsPerWeek < 1 || hoursPerLesson === null) {
        skipped++;
        continue;
      }

      subjects.push({
        id: generateId("s"),
        name: name,
        lessonsPerWeek: lessonsPerWeek,
        hoursPerLesson: hoursPerLesson,
      });
      imported++;
    }

    saveSubjects();
    renderSubjectList();
    showToast(
      "Imported " + imported + " subject(s)" + (skipped ? ", skipped " + skipped + " row(s)." : "."),
      imported ? "success" : "error"
    );
  }

  function initSubjectsModule() {
    if (!subjectForm) {
      return;
    }

    loadSubjects();
    renderSubjectList();

    subjectForm.addEventListener("submit", handleSubjectFormSubmit);

    if (subjectFormCancelBtn) {
      subjectFormCancelBtn.addEventListener("click", resetSubjectForm);
    }

    if (subjectListBody) {
      subjectListBody.addEventListener("click", function (event) {
        const editBtn = event.target.closest(".btn-edit-subject");
        const delBtn = event.target.closest(".btn-delete-subject");
        if (editBtn) {
          startEditSubject(editBtn.getAttribute("data-id"));
        } else if (delBtn) {
          const id = delBtn.getAttribute("data-id");
          if (id && confirm("Delete this subject?")) {
            deleteSubject(id);
          }
        }
      });
    }

    if (subjectCsvExportBtn) {
      subjectCsvExportBtn.addEventListener("click", exportSubjectsCsv);
    }

    bindCsvImport(subjectCsvImportInput, importSubjectsFromCsv);

    document.addEventListener("timetable:updated", function (event) {
      const entity = event.detail && event.detail.entity;
      if (entity === "subjects" || entity === "all") {
        loadSubjects();
        renderSubjectList();
        if (!editingSubjectId) {
          resetSubjectForm();
        }
      }
    });
  }

  /* ========== Classes module ========== */

  const CLASS_STORAGE_KEY = "timetable_classes";

  let classes = [];
  let editingClassId = null;

  const classForm = document.getElementById("class-form");
  const classNameInput = document.getElementById("class-name");
  const classStudentsInput = document.getElementById("class-students");
  const classSubjectsPicker = document.getElementById("class-subjects-picker");
  const classSubjectsEmpty = document.getElementById("class-subjects-empty");
  const classSubjectsFallback = document.getElementById("class-subjects-fallback");
  const classListBody = document.getElementById("class-list-body");
  const classListWrap = document.getElementById("class-list-wrap");
  const classListEmpty = document.getElementById("class-list-empty");
  const classCountEl = document.getElementById("class-count");
  const classFormTitle = document.getElementById("class-form-title");
  const classFormSubmitBtn = document.getElementById("class-form-submit");
  const classFormCancelBtn = document.getElementById("class-form-cancel");
  const classCsvExportBtn = document.getElementById("class-csv-export");
  const classCsvImportInput = document.getElementById("class-csv-import");

  /**
   * Read subject names from Subjects tab storage for class pickers.
   * @returns {string[]}
   */
  function getRegisteredSubjectNames() {
    try {
      const raw = localStorage.getItem(SUBJECT_STORAGE_KEY);
      const list = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(list)) {
        return [];
      }
      return list
        .map(function (s) {
          return (s.name || "").trim();
        })
        .filter(Boolean);
    } catch (e) {
      return [];
    }
  }

  /**
   * Parse subjects string into trimmed array (comma or semicolon).
   * @param {string} raw
   * @returns {string[]}
   */
  function parseClassSubjectsList(raw) {
    return (raw || "")
      .split(/[,;]/)
      .map(function (s) {
        return s.trim();
      })
      .filter(Boolean);
  }

  /**
   * Build checkbox list from registered subjects; show fallback input if none.
   * @param {string[]} [selectedNames]
   */
  function renderClassSubjectsPicker(selectedNames) {
    const registered = getRegisteredSubjectNames();
    const selected = selectedNames || [];

    if (!classSubjectsPicker) {
      return;
    }

    classSubjectsPicker.innerHTML = "";

    if (registered.length === 0) {
      classSubjectsPicker.classList.add("hidden");
      if (classSubjectsEmpty) {
        classSubjectsEmpty.classList.remove("hidden");
      }
      if (classSubjectsFallback) {
        classSubjectsFallback.classList.remove("hidden");
        if (selected.length > 0) {
          classSubjectsFallback.value = selected.join(", ");
        }
      }
      return;
    }

    classSubjectsPicker.classList.remove("hidden");
    if (classSubjectsEmpty) {
      classSubjectsEmpty.classList.add("hidden");
    }
    if (classSubjectsFallback) {
      classSubjectsFallback.classList.add("hidden");
      classSubjectsFallback.value = "";
    }

    registered.forEach(function (name) {
      const label = document.createElement("label");
      label.className = "checkbox-item";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.name = "class-subject";
      input.value = name;
      if (selected.indexOf(name) !== -1) {
        input.checked = true;
      }
      label.appendChild(input);
      label.appendChild(document.createTextNode(" " + name));
      classSubjectsPicker.appendChild(label);
    });
  }

  /**
   * Get selected subject names from checkboxes or fallback text input.
   * @returns {string[]}
   */
  function getSelectedClassSubjects() {
    const registered = getRegisteredSubjectNames();
    if (registered.length === 0 && classSubjectsFallback) {
      return parseClassSubjectsList(classSubjectsFallback.value);
    }
    const checked = [];
    if (classSubjectsPicker) {
      classSubjectsPicker.querySelectorAll("input[name=\"class-subject\"]:checked").forEach(function (input) {
        if (input.value) {
          checked.push(input.value);
        }
      });
    }
    return checked;
  }

  function loadClasses() {
    try {
      const raw = localStorage.getItem(CLASS_STORAGE_KEY);
      classes = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(classes)) {
        classes = [];
      }
    } catch (e) {
      classes = [];
    }
  }

  function saveClasses() {
    localStorage.setItem(CLASS_STORAGE_KEY, JSON.stringify(classes));
  }

  function resetClassForm() {
    editingClassId = null;
    if (classForm) {
      classForm.reset();
    }
    renderClassSubjectsPicker([]);
    if (classFormTitle) {
      classFormTitle.textContent = "Add New Class";
    }
    if (classFormSubmitBtn) {
      classFormSubmitBtn.textContent = "Add Class";
    }
    if (classFormCancelBtn) {
      classFormCancelBtn.classList.add("hidden");
    }
  }

  function renderClassList() {
    if (!classListBody || !classCountEl) {
      return;
    }

    classCountEl.textContent = String(classes.length);

    if (classes.length === 0) {
      classListEmpty.classList.remove("hidden");
      classListWrap.classList.add("hidden");
      classListBody.innerHTML = "";
      return;
    }

    classListEmpty.classList.add("hidden");
    classListWrap.classList.remove("hidden");

    classListBody.innerHTML = classes
      .map(function (c) {
        const subjectsText = (c.subjects || []).join(", ");
        return (
          "<tr data-id=\"" +
          c.id +
          "\">" +
          "<td>" +
          escapeHtml(c.name) +
          "</td>" +
          "<td>" +
          escapeHtml(String(c.studentCount)) +
          "</td>" +
          "<td>" +
          escapeHtml(subjectsText) +
          "</td>" +
          "<td class=\"actions-cell\">" +
          "<button type=\"button\" class=\"btn btn-ghost btn-sm btn-edit-class\" data-id=\"" +
          c.id +
          "\">Edit</button> " +
          "<button type=\"button\" class=\"btn btn-danger btn-sm btn-delete-class\" data-id=\"" +
          c.id +
          "\">Delete</button>" +
          "</td>" +
          "</tr>"
        );
      })
      .join("");
  }

  function startEditClass(id) {
    const item = classes.find(function (c) {
      return c.id === id;
    });
    if (!item) {
      return;
    }
    editingClassId = id;
    classNameInput.value = item.name;
    classStudentsInput.value = String(item.studentCount);
    renderClassSubjectsPicker(item.subjects || []);
    classFormTitle.textContent = "Edit Class";
    classFormSubmitBtn.textContent = "Save Changes";
    classFormCancelBtn.classList.remove("hidden");
    classNameInput.focus();
  }

  function deleteClass(id) {
    classes = classes.filter(function (c) {
      return c.id !== id;
    });
    saveClasses();
    renderClassList();
    if (editingClassId === id) {
      resetClassForm();
    }
    showToast("Class removed.", "success");
  }

  function getClassFromForm() {
    const name = (classNameInput.value || "").trim();
    const studentsRaw = classStudentsInput.value;
    const studentCount = parseInt(studentsRaw, 10);
    const subjectList = getSelectedClassSubjects();

    if (!name) {
      showToast("Please enter a class name.", "error");
      classNameInput.focus();
      return null;
    }
    if (!studentsRaw || isNaN(studentCount) || studentCount < 1) {
      showToast("Please enter a valid number of students (1 or more).", "error");
      classStudentsInput.focus();
      return null;
    }
    if (subjectList.length === 0) {
      showToast("Please select or enter at least one subject.", "error");
      return null;
    }

    return { name: name, studentCount: studentCount, subjects: subjectList };
  }

  function handleClassFormSubmit(event) {
    event.preventDefault();
    const payload = getClassFromForm();
    if (!payload) {
      return;
    }

    if (editingClassId) {
      const idx = classes.findIndex(function (c) {
        return c.id === editingClassId;
      });
      if (idx !== -1) {
        classes[idx] = Object.assign({}, classes[idx], payload);
      }
      saveClasses();
      renderClassList();
      resetClassForm();
      showToast("Class updated.", "success");
    } else {
      classes.push({
        id: generateId("cl"),
        name: payload.name,
        studentCount: payload.studentCount,
        subjects: payload.subjects,
      });
      saveClasses();
      renderClassList();
      resetClassForm();
      showToast("Class added.", "success");
    }
  }

  function exportClassesCsv() {
    const rows = ["Class Name,Number of Students,Subjects"];
    classes.forEach(function (c) {
      const subjectsStr = (c.subjects || []).join("; ");
      rows.push(
        csvEscape(c.name) +
          "," +
          csvEscape(String(c.studentCount)) +
          "," +
          csvEscape(subjectsStr)
      );
    });
    downloadCsv("classes.csv", rows.join("\r\n"));
    showToast("CSV downloaded.", "success");
  }

  function importClassesFromCsv(text) {
    const lines = text.split(/\r?\n/).filter(function (l) {
      return l.trim();
    });
    if (lines.length === 0) {
      showToast("CSV file is empty.", "error");
      return;
    }

    let startIndex = 0;
    const firstFields = parseCsvLine(lines[0]);
    const col0 = (firstFields[0] || "").toLowerCase();
    if (col0.indexOf("class") !== -1 || col0 === "name") {
      startIndex = 1;
    }

    let imported = 0;
    let skipped = 0;

    for (let i = startIndex; i < lines.length; i++) {
      const fields = parseCsvLine(lines[i]);
      if (fields.length < 3) {
        skipped++;
        continue;
      }
      const name = (fields[0] || "").trim();
      const studentCount = parseInt((fields[1] || "").trim(), 10);
      const subjectList = parseClassSubjectsList((fields[2] || "").replace(/;/g, ","));

      if (!name || isNaN(studentCount) || studentCount < 1 || subjectList.length === 0) {
        skipped++;
        continue;
      }

      classes.push({
        id: generateId("cl"),
        name: name,
        studentCount: studentCount,
        subjects: subjectList,
      });
      imported++;
    }

    saveClasses();
    renderClassList();
    showToast(
      "Imported " + imported + " class(es)" + (skipped ? ", skipped " + skipped + " row(s)." : "."),
      imported ? "success" : "error"
    );
  }

  function initClassesModule() {
    if (!classForm) {
      return;
    }

    loadClasses();
    renderClassSubjectsPicker([]);
    renderClassList();

    classForm.addEventListener("submit", handleClassFormSubmit);

    if (classFormCancelBtn) {
      classFormCancelBtn.addEventListener("click", resetClassForm);
    }

    if (classListBody) {
      classListBody.addEventListener("click", function (event) {
        const editBtn = event.target.closest(".btn-edit-class");
        const delBtn = event.target.closest(".btn-delete-class");
        if (editBtn) {
          startEditClass(editBtn.getAttribute("data-id"));
        } else if (delBtn) {
          const id = delBtn.getAttribute("data-id");
          if (id && confirm("Delete this class?")) {
            deleteClass(id);
          }
        }
      });
    }

    if (classCsvExportBtn) {
      classCsvExportBtn.addEventListener("click", exportClassesCsv);
    }

    bindCsvImport(classCsvImportInput, importClassesFromCsv);

    // Refresh subject checkboxes when user opens Classes tab (subjects may have been added)
    const classesTabBtn = document.getElementById("tab-classes");
    if (classesTabBtn) {
      classesTabBtn.addEventListener("click", function () {
        if (!editingClassId) {
          renderClassSubjectsPicker([]);
        } else {
          const item = classes.find(function (c) {
            return c.id === editingClassId;
          });
          renderClassSubjectsPicker(item ? item.subjects : []);
        }
      });
    }

    document.addEventListener("timetable:updated", function (event) {
      const entity = event.detail && event.detail.entity;
      if (entity === "classes" || entity === "all") {
        loadClasses();
        renderClassList();
        if (!editingClassId) {
          resetClassForm();
        } else {
          const item = classes.find(function (c) {
            return c.id === editingClassId;
          });
          renderClassSubjectsPicker(item ? item.subjects : []);
        }
      }
    });
  }

  /* ========== Timetables module (auto-generate & view) ========== */

  const TIMETABLE_STORAGE_KEY = "timetable_generated";
  const LUNCH_OPTIONS = [
    { label: "12:00–13:00", slots: ["12:00", "12:30"] },
    { label: "13:00–14:00", slots: ["13:00", "13:30"] },
  ];

  let generatedTimetable = null;

  const generateTimetablesBtn = document.getElementById("generate-timetables");
  const timetableClassSelect = document.getElementById("timetable-class-select");
  const timetableStatus = document.getElementById("timetable-status");
  const timetableGridWrap = document.getElementById("timetable-grid-wrap");
  const timetableGrid = document.getElementById("timetable-view-grid");
  const timetableLegend = document.getElementById("timetable-legend");
  const timetableEmpty = document.getElementById("timetable-empty");

  function loadStorageArray(key) {
    try {
      const raw = localStorage.getItem(key);
      const data = raw ? JSON.parse(raw) : [];
      return Array.isArray(data) ? data : [];
    } catch (e) {
      return [];
    }
  }

  function normalizeName(name) {
    return (name || "").trim().toLowerCase();
  }

  /** Convert hours per lesson to number of 30-minute slots. */
  function hoursToSlotCount(hours) {
    return Math.max(1, Math.round(Number(hours) * 2));
  }

  /** Get consecutive slot times starting at index i. */
  function getSlotRange(startIndex, count) {
    return TIME_SLOTS.slice(startIndex, startIndex + count);
  }

  function endTimeFromSlots(times) {
    if (!times.length) {
      return "";
    }
    const last = times[times.length - 1];
    const idx = TIME_SLOTS.indexOf(last);
    if (idx === -1 || idx >= TIME_SLOTS.length - 1) {
      return "17:30";
    }
    return TIME_SLOTS[idx + 1];
  }

  function findSubjectMeta(subjectName, subjectsList) {
    const key = normalizeName(subjectName);
    return subjectsList.find(function (s) {
      return normalizeName(s.name) === key;
    });
  }

  function teacherCanTeach(teacher, subjectName) {
    const key = normalizeName(subjectName);
    return (teacher.subjects || []).some(function (s) {
      return normalizeName(s) === key;
    });
  }

  function getEligibleTeachers(subjectName, teachersList) {
    return teachersList.filter(function (t) {
      return teacherCanTeach(t, subjectName);
    });
  }

  function getSuitableRooms(studentCount, roomsList) {
    return roomsList
      .filter(function (r) {
        return r.capacity >= studentCount;
      })
      .sort(function (a, b) {
        return a.capacity - b.capacity;
      });
  }

  /**
   * Build flat list of lessons to schedule across all classes.
   */
  function buildLessonQueue(classesList, subjectsList) {
    const queue = [];
    const warnings = [];
    classesList.forEach(function (cls) {
      (cls.subjects || []).forEach(function (subjectName) {
        const meta = findSubjectMeta(subjectName, subjectsList);
        if (!meta) {
          warnings.push(cls.name + ": subject \"" + subjectName + "\" not found in Subjects tab.");
          return;
        }
        const perWeek = Math.min(meta.lessonsPerWeek, DAYS.length);
        const slotCount = hoursToSlotCount(meta.hoursPerLesson);
        for (let i = 0; i < perWeek; i++) {
          queue.push({
            classId: cls.id,
            className: cls.name,
            studentCount: cls.studentCount,
            subjectName: meta.name,
            slotCount: slotCount,
            lessonIndex: i,
          });
        }
        if (meta.lessonsPerWeek > DAYS.length) {
          warnings.push(
            cls.name +
              ": " +
              meta.name +
              " needs " +
              meta.lessonsPerWeek +
              " lessons/week but only " +
              DAYS.length +
              " weekdays (max 1 per day)."
          );
        }
      });
    });
    return { queue: queue, warnings: warnings };
  }

  function createSchedulerState() {
    return {
      teacherBusy: {},
      roomBusy: {},
      classSubjectDay: {},
      teacherLoads: {},
      schedules: {},
    };
  }

  function busyKey(resourceId, day, time) {
    return resourceId + "|" + slotKey(day, time);
  }

  function isResourceFree(busyMap, resourceId, day, times) {
    for (let i = 0; i < times.length; i++) {
      if (busyMap[busyKey(resourceId, day, times[i])]) {
        return false;
      }
    }
    return true;
  }

  function markBusy(busyMap, resourceId, day, times, value) {
    times.forEach(function (time) {
      busyMap[busyKey(resourceId, day, time)] = value;
    });
  }

  function classSubjectDayKey(classId, day, subject) {
    return classId + "|" + day + "|" + normalizeName(subject);
  }

  function getTeacherLoad(state, teacherId) {
    return state.teacherLoads[teacherId] || 0;
  }

  function bumpTeacherLoad(state, teacherId, delta) {
    state.teacherLoads[teacherId] = getTeacherLoad(state, teacherId) + delta;
  }

  function getValidStartIndices(slotCount, lunchSlots) {
    const indices = [];
    for (let i = 0; i <= TIME_SLOTS.length - slotCount; i++) {
      const times = getSlotRange(i, slotCount);
      let overlapsLunch = false;
      for (let j = 0; j < times.length; j++) {
        if (lunchSlots.indexOf(times[j]) !== -1) {
          overlapsLunch = true;
          break;
        }
      }
      if (!overlapsLunch) {
        indices.push(i);
      }
    }
    return indices;
  }

  function teacherAvailableForSlots(teacher, day, times) {
    const avail = teacher.availability || {};
    for (let i = 0; i < times.length; i++) {
      if (!avail[slotKey(day, times[i])]) {
        return false;
      }
    }
    return true;
  }

  function pickDaysForLesson(lesson, state, classId) {
    const days = DAYS.slice();
    days.sort(function (a, b) {
      const aUsed = state.classSubjectDay[classSubjectDayKey(classId, a, lesson.subjectName)] ? 1 : 0;
      const bUsed = state.classSubjectDay[classSubjectDayKey(classId, b, lesson.subjectName)] ? 1 : 0;
      if (aUsed !== bUsed) {
        return aUsed - bUsed;
      }
      return Math.random() - 0.5;
    });
    return days.filter(function (day) {
      return !state.classSubjectDay[classSubjectDayKey(classId, day, lesson.subjectName)];
    });
  }

  /**
   * Try to place one lesson; returns entry object or null.
   */
  function tryPlaceLesson(lesson, state, teachersList, roomsList, lunchSlots) {
    const classId = lesson.classId;
    if (!state.schedules[classId]) {
      state.schedules[classId] = {
        classId: classId,
        className: lesson.className,
        studentCount: lesson.studentCount,
        lunchSlots: lunchSlots,
        entries: [],
      };
    }

    const suitableRooms = getSuitableRooms(lesson.studentCount, roomsList);
    if (suitableRooms.length === 0) {
      return null;
    }

    const eligibleTeachers = getEligibleTeachers(lesson.subjectName, teachersList);
    if (eligibleTeachers.length === 0) {
      return null;
    }

    const days = pickDaysForLesson(lesson, state, classId);
    const startIndices = getValidStartIndices(lesson.slotCount, lunchSlots);

    for (let d = 0; d < days.length; d++) {
      const day = days[d];
      const shuffledStarts = startIndices.slice().sort(function () {
        return Math.random() - 0.5;
      });

      for (let s = 0; s < shuffledStarts.length; s++) {
        const times = getSlotRange(shuffledStarts[s], lesson.slotCount);

        const sortedTeachers = eligibleTeachers.slice().sort(function (a, b) {
          return getTeacherLoad(state, a.id) - getTeacherLoad(state, b.id);
        });

        for (let t = 0; t < sortedTeachers.length; t++) {
          const teacher = sortedTeachers[t];
          if (!teacherAvailableForSlots(teacher, day, times)) {
            continue;
          }
          if (!isResourceFree(state.teacherBusy, teacher.id, day, times)) {
            continue;
          }

          for (let r = 0; r < suitableRooms.length; r++) {
            const room = suitableRooms[r];
            if (!isResourceFree(state.roomBusy, room.id, day, times)) {
              continue;
            }

            markBusy(state.teacherBusy, teacher.id, day, times, true);
            markBusy(state.roomBusy, room.id, day, times, true);
            bumpTeacherLoad(state, teacher.id, times.length);
            state.classSubjectDay[classSubjectDayKey(classId, day, lesson.subjectName)] = true;

            const slotKeys = times.map(function (time) {
              return slotKey(day, time);
            });

            return {
              subject: lesson.subjectName,
              day: day,
              startTime: times[0],
              endTime: endTimeFromSlots(times),
              slotKeys: slotKeys,
              teacherId: teacher.id,
              teacherName: teacher.name,
              roomId: room.id,
              roomName: room.name,
            };
          }
        }
      }
    }
    return null;
  }

  /**
   * Run scheduler with optional lunch option index and random seed attempts.
   */
  function runScheduler(classesList, subjectsList, teachersList, roomsList, lunchOptionIndex) {
    const lunchSlots = LUNCH_OPTIONS[lunchOptionIndex].slots;
    const state = createSchedulerState();
    const warnings = [];
    const failures = [];

    classesList.forEach(function (cls) {
      state.schedules[cls.id] = {
        classId: cls.id,
        className: cls.name,
        studentCount: cls.studentCount,
        lunchSlots: lunchSlots,
        entries: [],
      };
    });

    const built = buildLessonQueue(classesList, subjectsList);
    warnings.push.apply(warnings, built.warnings);
    const queue = built.queue;

    queue.sort(function (a, b) {
      const teachersA = getEligibleTeachers(a.subjectName, teachersList).length;
      const teachersB = getEligibleTeachers(b.subjectName, teachersList).length;
      if (a.slotCount !== b.slotCount) {
        return b.slotCount - a.slotCount;
      }
      return teachersA - teachersB;
    });

    queue.forEach(function (lesson) {
      const entry = tryPlaceLesson(lesson, state, teachersList, roomsList, lunchSlots);
      if (entry) {
        state.schedules[lesson.classId].entries.push(entry);
      } else {
        failures.push(
          lesson.className + " – " + lesson.subjectName + " (lesson " + (lesson.lessonIndex + 1) + ")"
        );
      }
    });

    return {
      schedules: state.schedules,
      warnings: warnings,
      failures: failures,
      lunchLabel: LUNCH_OPTIONS[lunchOptionIndex].label,
    };
  }

  function generateAllTimetables() {
    const teachersList = loadStorageArray(STORAGE_KEY);
    const roomsList = loadStorageArray(CLASSROOM_STORAGE_KEY);
    const subjectsList = loadStorageArray(SUBJECT_STORAGE_KEY);
    const classesList = loadStorageArray(CLASS_STORAGE_KEY);

    if (classesList.length === 0) {
      showToast("Add at least one class before generating.", "error");
      setTimetableStatus("Add classes, subjects, teachers, and classrooms first.", "error");
      return null;
    }
    if (subjectsList.length === 0) {
      showToast("Add subjects before generating.", "error");
      return null;
    }
    if (teachersList.length === 0) {
      showToast("Add teachers before generating.", "error");
      return null;
    }
    if (roomsList.length === 0) {
      showToast("Add classrooms before generating.", "error");
      return null;
    }

    let bestResult = null;
    let bestFailCount = Infinity;

    for (let lunchIdx = 0; lunchIdx < LUNCH_OPTIONS.length; lunchIdx++) {
      for (let attempt = 0; attempt < 8; attempt++) {
        const result = runScheduler(
          classesList,
          subjectsList,
          teachersList,
          roomsList,
          lunchIdx
        );
        const failCount = result.failures.length;
        if (failCount < bestFailCount) {
          bestFailCount = failCount;
          bestResult = result;
        }
        if (failCount === 0) {
          break;
        }
      }
      if (bestFailCount === 0) {
        break;
      }
    }

    generatedTimetable = {
      generatedAt: new Date().toISOString(),
      lunchLabel: bestResult.lunchLabel,
      schedules: bestResult.schedules,
      warnings: bestResult.warnings,
      failures: bestResult.failures,
      success: bestResult.failures.length === 0,
    };

    localStorage.setItem(TIMETABLE_STORAGE_KEY, JSON.stringify(generatedTimetable));
    return generatedTimetable;
  }

  function setTimetableStatus(message, type) {
    if (!timetableStatus) {
      return;
    }
    timetableStatus.textContent = message;
    timetableStatus.className = "timetable-status timetable-status--" + (type || "ok");
  }

  function populateClassSelect() {
    if (!timetableClassSelect) {
      return;
    }
    timetableClassSelect.innerHTML = "";
    if (!generatedTimetable || !generatedTimetable.schedules) {
      timetableClassSelect.disabled = true;
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = "— Generate timetables first —";
      timetableClassSelect.appendChild(opt);
      return;
    }

    const ids = Object.keys(generatedTimetable.schedules);
    if (ids.length === 0) {
      timetableClassSelect.disabled = true;
      return;
    }

    ids.forEach(function (id, index) {
      const sched = generatedTimetable.schedules[id];
      const option = document.createElement("option");
      option.value = id;
      option.textContent = sched.className;
      if (index === 0) {
        option.selected = true;
      }
      timetableClassSelect.appendChild(option);
    });
    timetableClassSelect.disabled = false;
  }

  /**
   * Render weekly grid for one class schedule.
   */
  function renderTimetableGrid(classId) {
    if (!timetableGrid || !generatedTimetable) {
      return;
    }

    const sched = generatedTimetable.schedules[classId];
    if (!sched) {
      timetableGrid.innerHTML = "";
      return;
    }

    const lunchSlots = sched.lunchSlots || LUNCH_OPTIONS[0].slots;
    const cellMap = {};

    (sched.entries || []).forEach(function (entry) {
      entry.slotKeys.forEach(function (key, idx) {
        if (idx === 0) {
          cellMap[key] = entry;
        } else {
          cellMap[key] = { rowspan: "cont" };
        }
      });
    });

    let html = "<thead><tr><th class=\"tt-time-col\">Time</th>";
    DAYS.forEach(function (day) {
      html += "<th>" + day + "</th>";
    });
    html += "</tr></thead><tbody>";

    const rowspanTracker = {};

    TIME_SLOTS.forEach(function (time) {
      html += "<tr><th class=\"tt-time-col\">" + time + "</th>";
      DAYS.forEach(function (day) {
        const key = slotKey(day, time);
        if (rowspanTracker[key]) {
          return;
        }

        if (lunchSlots.indexOf(time) !== -1) {
          if (time === lunchSlots[0]) {
            html +=
              "<td class=\"tt-cell-lunch\" rowspan=\"2\">Lunch<br><span class=\"tt-meta\">" +
              escapeHtml(generatedTimetable.lunchLabel || "") +
              "</span></td>";
            rowspanTracker[slotKey(day, lunchSlots[1])] = true;
          }
          return;
        }

        const cell = cellMap[key];
        if (!cell) {
          html += "<td class=\"tt-cell-empty\"></td>";
          return;
        }
        if (cell.rowspan === "cont") {
          return;
        }

        const rowSpan = cell.slotKeys.length;
        for (let i = 1; i < rowSpan; i++) {
          rowspanTracker[cell.slotKeys[i]] = true;
        }

        html +=
          "<td class=\"tt-cell-lesson\" rowspan=\"" +
          rowSpan +
          "\"><span class=\"tt-subject\">" +
          escapeHtml(cell.subject) +
          "</span><span class=\"tt-meta\">" +
          escapeHtml(cell.teacherName) +
          "</span><span class=\"tt-meta\">" +
          escapeHtml(cell.roomName) +
          "</span></td>";
      });
      html += "</tr>";
    });

    html += "</tbody>";
    timetableGrid.innerHTML = html;

    if (timetableLegend) {
      const n = (sched.entries || []).length;
      timetableLegend.textContent =
        sched.className +
        " · " +
        n +
        " lesson block(s) scheduled · Lunch: " +
        (generatedTimetable.lunchLabel || "12:00–13:00");
    }
  }

  function updateTimetableView() {
    const hasSchedules =
      generatedTimetable &&
      generatedTimetable.schedules &&
      Object.keys(generatedTimetable.schedules).length > 0;

    if (timetableEmpty) {
      timetableEmpty.classList.toggle("hidden", hasSchedules);
    }
    if (timetableGridWrap) {
      timetableGridWrap.classList.toggle("hidden", !hasSchedules);
    }

    if (!hasSchedules) {
      return;
    }

    const classId = timetableClassSelect ? timetableClassSelect.value : "";
    if (classId) {
      renderTimetableGrid(classId);
    }
  }

  function loadGeneratedTimetable() {
    try {
      const raw = localStorage.getItem(TIMETABLE_STORAGE_KEY);
      generatedTimetable = raw ? JSON.parse(raw) : null;
    } catch (e) {
      generatedTimetable = null;
    }
  }

  function onGenerateClick() {
    const result = generateAllTimetables();
    if (!result) {
      return;
    }

    populateClassSelect();

    let msg =
      "Generated at " +
      new Date(result.generatedAt).toLocaleString() +
      ". Lunch window: " +
      result.lunchLabel +
      ".";
    let statusType = "ok";

    if (result.warnings.length > 0) {
      msg += " Warnings: " + result.warnings.join(" ");
      statusType = "warn";
    }
    if (result.failures.length > 0) {
      msg +=
        " Could not schedule: " +
        result.failures.join("; ") +
        ". Add teachers/rooms or availability and try again.";
      statusType = "warn";
      showToast("Timetable generated with gaps.", "error");
    } else {
      showToast("Timetables generated successfully.", "success");
    }

    setTimetableStatus(msg, statusType);
    updateTimetableView();
  }

  function initTimetablesModule() {
    loadGeneratedTimetable();
    populateClassSelect();
    if (generatedTimetable && generatedTimetable.generatedAt) {
      const failNote =
        generatedTimetable.failures && generatedTimetable.failures.length
          ? " Some lessons could not be scheduled."
          : "";
      setTimetableStatus(
        "Last generated: " +
          new Date(generatedTimetable.generatedAt).toLocaleString() +
          "." +
          failNote,
        generatedTimetable.success ? "ok" : "warn"
      );
    }
    updateTimetableView();

    if (generateTimetablesBtn) {
      generateTimetablesBtn.addEventListener("click", onGenerateClick);
    }

    if (timetableClassSelect) {
      timetableClassSelect.addEventListener("change", function () {
        renderTimetableGrid(timetableClassSelect.value);
      });
    }
  }

  /* ========== Chat to Schedule module ========== */

  const CHAT_COMMAND_EXAMPLES = [
    "help — show all commands",
    "add teacher [name] subjects [Math, English]",
    "add classroom [name] capacity [30]",
    "add subject [name] lessons [4] hours [1.5]",
    "add class [name] students [32] subjects [Math, English]",
    "list teachers | list classrooms | list subjects | list classes",
    "sick leave [teacher name] — find substitute teachers for their lessons",
    "substitute for [teacher] on [Mon] [10:00] — cover one lesson slot",
  ];

  const chatMessages = document.getElementById("chat-messages");
  const chatForm = document.getElementById("chat-form");
  const chatInput = document.getElementById("chat-input");
  const chatCommandsList = document.getElementById("chat-commands-list");

  /** Full Mon–Fri availability for teachers added via chat (edit in Teachers tab if needed). */
  function buildFullAvailability() {
    const availability = {};
    DAYS.forEach(function (day) {
      TIME_SLOTS.forEach(function (time) {
        availability[slotKey(day, time)] = true;
      });
    });
    return availability;
  }

  function appendChatMessage(role, text) {
    if (!chatMessages) {
      return;
    }
    const bubble = document.createElement("div");
    bubble.className = "chat-bubble chat-bubble--" + (role === "user" ? "user" : "bot");
    bubble.textContent = text;
    chatMessages.appendChild(bubble);
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  function getHelpText() {
    return (
      "Here are commands you can use:\n\n" +
      CHAT_COMMAND_EXAMPLES.map(function (c, i) {
        return i + 1 + ". " + c;
      }).join("\n")
    );
  }

  function findTeacherByName(name, teachersList) {
    const key = normalizeName(name);
    return teachersList.find(function (t) {
      return normalizeName(t.name) === key;
    }) || teachersList.find(function (t) {
      return normalizeName(t.name).indexOf(key) !== -1 || key.indexOf(normalizeName(t.name)) !== -1;
    });
  }

  function loadTimetableFromStorage() {
    try {
      const raw = localStorage.getItem(TIMETABLE_STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  /** Build map of teacherId -> Set of slot keys they are teaching. */
  function buildTeacherSlotUsage(timetable, excludeTeacherId) {
    const usage = {};
    if (!timetable || !timetable.schedules) {
      return usage;
    }
    Object.keys(timetable.schedules).forEach(function (classId) {
      const sched = timetable.schedules[classId];
      (sched.entries || []).forEach(function (entry) {
        if (!entry.teacherId || entry.teacherId === excludeTeacherId) {
          return;
        }
        if (!usage[entry.teacherId]) {
          usage[entry.teacherId] = {};
        }
        (entry.slotKeys || []).forEach(function (key) {
          usage[entry.teacherId][key] = true;
        });
      });
    });
    return usage;
  }

  function slotKeysToDayTimes(slotKeys) {
    return (slotKeys || []).map(function (key) {
      const dash = key.indexOf("-");
      return { day: key.slice(0, dash), time: key.slice(dash + 1) };
    });
  }

  function findSubstitutesForEntry(entry, sickTeacherId, teachersList, timetable) {
    const usage = buildTeacherSlotUsage(timetable, sickTeacherId);
    const dayTimes = slotKeysToDayTimes(entry.slotKeys);
    const times = dayTimes.map(function (dt) {
      return dt.time;
    });
    const day = entry.day || (dayTimes[0] && dayTimes[0].day);

    return teachersList
      .filter(function (t) {
        if (t.id === sickTeacherId) {
          return false;
        }
        if (!teacherCanTeach(t, entry.subject)) {
          return false;
        }
        if (!teacherAvailableForSlots(t, day, times)) {
          return false;
        }
        const busy = usage[t.id] || {};
        for (let i = 0; i < (entry.slotKeys || []).length; i++) {
          if (busy[entry.slotKeys[i]]) {
            return false;
          }
        }
        return true;
      })
      .sort(function (a, b) {
        const loadA = Object.keys(usage[a.id] || {}).length;
        const loadB = Object.keys(usage[b.id] || {}).length;
        return loadA - loadB;
      });
  }

  function handleSickLeaveCommand(text) {
    const timetable = loadTimetableFromStorage();
    if (!timetable || !timetable.schedules) {
      return "Generate timetables first (Timetables tab), then ask about sick leave substitutes.";
    }

    const teachersList = loadStorageArray(STORAGE_KEY);
    let teacherName = "";

    const patterns = [
      /sick\s+leave\s+(?:for\s+)?(.+)/i,
      /substitute\s+(?:for|teacher\s+for)\s+(.+)/i,
      /who\s+can\s+(?:cover|take)\s+(.+?)(?:'s|\s+lesson|\s+class)/i,
      /find\s+substitute\s+(?:for\s+)?(.+)/i,
    ];

    for (let i = 0; i < patterns.length; i++) {
      const m = text.match(patterns[i]);
      if (m) {
        teacherName = (m[1] || "").trim();
        break;
      }
    }

    if (!teacherName) {
      return "Please name the teacher, e.g. sick leave Jane Smith";
    }

    const teacher = findTeacherByName(teacherName, teachersList);
    if (!teacher) {
      return "Teacher \"" + teacherName + "\" not found. Use list teachers to see names.";
    }

    const lessons = [];
    Object.keys(timetable.schedules).forEach(function (classId) {
      const sched = timetable.schedules[classId];
      (sched.entries || []).forEach(function (entry) {
        if (
          entry.teacherId === teacher.id ||
          normalizeName(entry.teacherName) === normalizeName(teacher.name)
        ) {
          lessons.push({
            className: sched.className,
            entry: entry,
          });
        }
      });
    });

    if (lessons.length === 0) {
      return (
        teacher.name +
        " has no lessons in the current timetable. Generate timetables or check the teacher name."
      );
    }

    let reply =
      "Sick leave — substitute options for " +
      teacher.name +
      " (" +
      lessons.length +
      " lesson block(s)):\n\n";

    lessons.forEach(function (item, index) {
      const e = item.entry;
      const subs = findSubstitutesForEntry(e, teacher.id, teachersList, timetable);
      reply +=
        index +
        1 +
        ". " +
        item.className +
        " · " +
        e.subject +
        " · " +
        e.day +
        " " +
        e.startTime +
        "–" +
        e.endTime +
        " · " +
        e.roomName +
        "\n";
      if (subs.length === 0) {
        reply += "   No available substitute found (check availability & subject skills).\n";
      } else {
        reply +=
          "   Substitutes: " +
          subs
            .map(function (s) {
              return s.name;
            })
            .join(", ") +
          "\n";
      }
    });

    reply += "\nTip: Assign substitutes manually in Timetables or adjust teacher availability.";
    return reply;
  }

  function handleSubstituteSlotCommand(text) {
    const m = text.match(
      /substitute\s+for\s+(.+?)\s+on\s+(Mon|Tue|Wed|Thu|Fri)\s+(\d{1,2}:\d{2})/i
    );
    if (!m) {
      return null;
    }

    const timetable = loadTimetableFromStorage();
    if (!timetable) {
      return "Generate timetables first.";
    }

    const teachersList = loadStorageArray(STORAGE_KEY);
    const teacher = findTeacherByName(m[1].trim(), teachersList);
    if (!teacher) {
      return "Teacher not found.";
    }

    const day = m[2].charAt(0).toUpperCase() + m[2].slice(1).toLowerCase();
    const time = m[3];
    const key = slotKey(day, time);

    let found = null;
    Object.keys(timetable.schedules).forEach(function (classId) {
      const sched = timetable.schedules[classId];
      (sched.entries || []).forEach(function (entry) {
        if (
          (entry.teacherId === teacher.id ||
            normalizeName(entry.teacherName) === normalizeName(teacher.name)) &&
          entry.slotKeys &&
          entry.slotKeys.indexOf(key) !== -1
        ) {
          found = { sched: sched, entry: entry };
        }
      });
    });

    if (!found) {
      return "No lesson found for " + teacher.name + " on " + day + " at " + time + ".";
    }

    const subs = findSubstitutesForEntry(found.entry, teacher.id, teachersList, timetable);
    if (subs.length === 0) {
      return "No substitute available for that slot.";
    }
    return (
      "Substitutes for " +
      found.entry.subject +
      " (" +
      found.sched.className +
      "):\n" +
      subs.map(function (s) {
        return "• " + s.name;
      }).join("\n")
    );
  }

  function chatAddTeacher(text) {
    const m =
      text.match(/add\s+teacher[:\s]+(.+?)\s+subjects?[:\s]+(.+)/i) ||
      text.match(/add\s+teacher\s+(.+?)\s+subjects?\s+(.+)/i);
    if (!m) {
      return null;
    }
    const name = m[1].trim();
    const subjectList = parseClassSubjectsList(m[2]);
    if (!name || subjectList.length === 0) {
      return "Use: add teacher [name] subjects [Math, English]";
    }

    const list = loadStorageArray(STORAGE_KEY);
    list.push({
      id: generateId("t"),
      name: name,
      subjects: subjectList,
      availability: buildFullAvailability(),
    });
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    notifyDataUpdated("teachers");
    return (
      "Added teacher \"" +
      name +
      "\" with subjects: " +
      subjectList.join(", ") +
      ". Full availability set (Mon–Fri 9:00–17:30) — adjust in Teachers tab if needed."
    );
  }

  function chatAddClassroom(text) {
    const m =
      text.match(/add\s+classroom[:\s]+(.+?)\s+capacity[:\s]+(\d+)/i) ||
      text.match(/add\s+classroom\s+(.+?)\s+capacity\s+(\d+)/i);
    if (!m) {
      return null;
    }
    const name = m[1].trim();
    const capacity = parseInt(m[2], 10);
    if (!name || isNaN(capacity) || capacity < 1) {
      return "Use: add classroom [name] capacity [30]";
    }

    const list = loadStorageArray(CLASSROOM_STORAGE_KEY);
    list.push({ id: generateId("c"), name: name, capacity: capacity });
    localStorage.setItem(CLASSROOM_STORAGE_KEY, JSON.stringify(list));
    notifyDataUpdated("classrooms");
    return "Added classroom \"" + name + "\" with capacity " + capacity + ".";
  }

  function chatAddSubject(text) {
    const m =
      text.match(/add\s+subject[:\s]+(.+?)\s+lessons?[:\s]+(\d+)\s+hours?[:\s]+([\d.]+)/i) ||
      text.match(/add\s+subject\s+(.+?)\s+lessons?\s+(\d+)\s+hours?\s+([\d.]+)/i);
    if (!m) {
      return null;
    }
    const name = m[1].trim();
    const lessonsPerWeek = parseInt(m[2], 10);
    const hoursPerLesson = parseFloat(m[3]);
    if (!name || isNaN(lessonsPerWeek) || lessonsPerWeek < 1 || isNaN(hoursPerLesson) || hoursPerLesson <= 0) {
      return "Use: add subject [name] lessons [4] hours [1.5]";
    }

    const list = loadStorageArray(SUBJECT_STORAGE_KEY);
    list.push({
      id: generateId("s"),
      name: name,
      lessonsPerWeek: lessonsPerWeek,
      hoursPerLesson: hoursPerLesson,
    });
    localStorage.setItem(SUBJECT_STORAGE_KEY, JSON.stringify(list));
    notifyDataUpdated("subjects");
    return (
      "Added subject \"" +
      name +
      "\" (" +
      lessonsPerWeek +
      " lessons/week, " +
      hoursPerLesson +
      " h/lesson)."
    );
  }

  function chatAddClass(text) {
    const m =
      text.match(/add\s+class[:\s]+(.+?)\s+students?[:\s]+(\d+)\s+subjects?[:\s]+(.+)/i) ||
      text.match(/add\s+class\s+(.+?)\s+students?\s+(\d+)\s+subjects?\s+(.+)/i);
    if (!m) {
      return null;
    }
    const name = m[1].trim();
    const studentCount = parseInt(m[2], 10);
    const subjectList = parseClassSubjectsList(m[3]);
    if (!name || isNaN(studentCount) || studentCount < 1 || subjectList.length === 0) {
      return "Use: add class [name] students [32] subjects [Math, English]";
    }

    const list = loadStorageArray(CLASS_STORAGE_KEY);
    list.push({
      id: generateId("cl"),
      name: name,
      studentCount: studentCount,
      subjects: subjectList,
    });
    localStorage.setItem(CLASS_STORAGE_KEY, JSON.stringify(list));
    notifyDataUpdated("classes");
    return (
      "Added class \"" +
      name +
      "\" (" +
      studentCount +
      " students) with subjects: " +
      subjectList.join(", ") +
      "."
    );
  }

  function chatListEntity(entity) {
    if (entity === "teachers") {
      const list = loadStorageArray(STORAGE_KEY);
      if (!list.length) {
        return "No teachers yet.";
      }
      return list
        .map(function (t, i) {
          return i + 1 + ". " + t.name + " — " + (t.subjects || []).join(", ");
        })
        .join("\n");
    }
    if (entity === "classrooms") {
      const list = loadStorageArray(CLASSROOM_STORAGE_KEY);
      if (!list.length) {
        return "No classrooms yet.";
      }
      return list
        .map(function (r, i) {
          return i + 1 + ". " + r.name + " — capacity " + r.capacity;
        })
        .join("\n");
    }
    if (entity === "subjects") {
      const list = loadStorageArray(SUBJECT_STORAGE_KEY);
      if (!list.length) {
        return "No subjects yet.";
      }
      return list
        .map(function (s, i) {
          return (
            i +
            1 +
            ". " +
            s.name +
            " — " +
            s.lessonsPerWeek +
            " lessons/week, " +
            s.hoursPerLesson +
            " h"
          );
        })
        .join("\n");
    }
    if (entity === "classes") {
      const list = loadStorageArray(CLASS_STORAGE_KEY);
      if (!list.length) {
        return "No classes yet.";
      }
      return list
        .map(function (c, i) {
          return (
            i +
            1 +
            ". " +
            c.name +
            " — " +
            c.studentCount +
            " students — " +
            (c.subjects || []).join(", ")
          );
        })
        .join("\n");
    }
    return null;
  }

  function processChatMessage(text) {
    const trimmed = (text || "").trim();
    if (!trimmed) {
      return "Please type a message.";
    }

    const lower = trimmed.toLowerCase();

    if (lower === "help" || lower === "?" || lower === "commands" || lower.indexOf("what can you") === 0) {
      return getHelpText();
    }

    const listMatch = lower.match(/^list\s+(teachers|classrooms|subjects|classes)$/);
    if (listMatch) {
      return chatListEntity(listMatch[1]);
    }

    const slotSub = handleSubstituteSlotCommand(trimmed);
    if (slotSub) {
      return slotSub;
    }

    if (
      lower.indexOf("sick") !== -1 ||
      lower.indexOf("substitute") !== -1 ||
      lower.indexOf("cover") !== -1
    ) {
      const sickReply = handleSickLeaveCommand(trimmed);
      if (sickReply) {
        return sickReply;
      }
    }

    const addTeacher = chatAddTeacher(trimmed);
    if (addTeacher) {
      return addTeacher;
    }

    const addRoom = chatAddClassroom(trimmed);
    if (addRoom) {
      return addRoom;
    }

    const addSubj = chatAddSubject(trimmed);
    if (addSubj) {
      return addSubj;
    }

    const addCls = chatAddClass(trimmed);
    if (addCls) {
      return addCls;
    }

    return (
      "I didn't understand that request.\n\n" +
      getHelpText()
    );
  }

  function initChatModule() {
    if (chatCommandsList) {
      CHAT_COMMAND_EXAMPLES.forEach(function (cmd) {
        const li = document.createElement("li");
        li.textContent = cmd;
        chatCommandsList.appendChild(li);
      });
    }

    appendChatMessage(
      "bot",
      "Hello! I can add teachers, classrooms, subjects, and classes, and help find substitutes when a teacher is on sick leave.\n\nType help to see all commands."
    );

    if (chatForm && chatInput) {
      chatForm.addEventListener("submit", function (event) {
        event.preventDefault();
        const text = chatInput.value.trim();
        if (!text) {
          return;
        }
        appendChatMessage("user", text);
        chatInput.value = "";
        const reply = processChatMessage(text);
        appendChatMessage("bot", reply);
      });
    }
  }

  initTeachersModule();
  initClassroomsModule();
  initSubjectsModule();
  initClassesModule();
  initTimetablesModule();
  initChatModule();
})();
