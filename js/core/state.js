/**
 * State Manager Module
 * Centralized application state management
 */

class StateManager {
  // Traces de débogage : muettes par défaut (elles disaient le nombre de lignes de chaque table, et logState() déverse tout l'état dans la console,
  // lisible par toute extension du navigateur). Pour les voir : localStorage.setItem('suiviProjetInnovationS:debug', '1'), puis recharger la page.
  static #trace(...args) {
    let on = false;
    try { on = window.localStorage.getItem('suiviProjetInnovationS:debug') === '1'; } catch (err) { /* stockage bloqué : traces coupées */ }
    if (on) console.debug(...args);
  }

  static #state = {
    projects: [],
    tasks: [],
    teamMembers: [],
    timeline: [],
    tables: {},
    currentProject: null,
    filters: {
      status: null,
      owner: null,
      dateRange: null
    }
  };

  // Generic table management
  static setTable(tableName, rows) {
    StateManager.#trace(`📦 [StateManager] Setting table ${tableName} (${rows?.length ?? 0} rows)`);
    this.#state.tables[tableName] = rows;
  }

  static getTable(tableName) {
    return this.#state.tables[tableName];
  }

  // Projects management
  static setProjects(projects) {
    StateManager.#trace(`📦 [StateManager] Setting ${projects.length} projects`);
    this.#state.projects = projects;
  }

  static getProjects() {
    return this.#state.projects;
  }

  static getProjectById(projectId) {
    const project = this.#state.projects.find(p => p.id === projectId);
    if (!project) {
      console.warn(`⚠️ [StateManager] Project not found: ${projectId}`);
    }
    return project;
  }

  static getProjectsByStatus(status) {
    return this.#state.projects.filter(p => p.fields?.status === status);
  }

  // Tasks management
  static setTasks(tasks) {
    StateManager.#trace(`📦 [StateManager] Setting ${tasks.length} tasks`);
    this.#state.tasks = tasks;
  }

  static getTasks() {
    return this.#state.tasks;
  }

  static getTasksByProject(projectId) {
    return this.#state.tasks.filter(t => t.fields?.projectId === projectId);
  }

  static getTasksByStatus(status) {
    return this.#state.tasks.filter(t => t.fields?.status === status);
  }

  // Team members management
  static setTeamMembers(members) {
    StateManager.#trace(`📦 [StateManager] Setting ${members.length} team members`);
    this.#state.teamMembers = members;
  }

  static getTeamMembers() {
    return this.#state.teamMembers;
  }

  // Timeline management
  static setTimeline(timeline) {
    StateManager.#trace(`📦 [StateManager] Setting ${timeline.length} timeline entries`);
    this.#state.timeline = timeline;
  }

  static getTimeline() {
    return this.#state.timeline;
  }

  // Current project
  static setCurrentProject(projectId) {
    StateManager.#trace(`🔍 [StateManager] Setting current project: ${projectId}`);
    this.#state.currentProject = projectId;
  }

  static getCurrentProject() {
    if (!this.#state.currentProject) {
      return null;
    }
    return this.getProjectById(this.#state.currentProject);
  }

  // Filters
  static setFilter(filterName, value) {
    StateManager.#trace(`🔎 [StateManager] Setting filter ${filterName} = ${value}`);
    this.#state.filters[filterName] = value;
  }

  static getFilter(filterName) {
    return this.#state.filters[filterName];
  }

  static clearFilters() {
    StateManager.#trace('🧹 [StateManager] Clearing all filters');
    this.#state.filters = {
      status: null,
      owner: null,
      dateRange: null
    };
  }

  // Debug
  static logState() {
    StateManager.#trace('📊 [StateManager] Current state:', this.#state);
  }

  static clearState() {
    StateManager.#trace('🧹 [StateManager] Clearing all state');
    this.#state = {
      projects: [],
      tasks: [],
      teamMembers: [],
      timeline: [],
      tables: {},
      currentProject: null,
      filters: {
        status: null,
        owner: null,
        dateRange: null
      }
    };
  }
}

// Expose the state manager under the name used by the application.
window.CoreState = StateManager;
