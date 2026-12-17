// Modelo de dados do sistema AIROS.
// Os nomes dos campos seguem o padrão snake_case do banco (Supabase/Postgres)
// para que o mesmo objeto circule entre a interface e o backend sem conversões.

export type Role = 'admin' | 'member';

/**
 * Módulos que o administrador libera para cada pessoa. O Meu painel (com a
 * agenda) e as próprias tarefas são de todos; administradores têm acesso a tudo.
 */
export type ModuleKey = 'projetos' | 'comercial' | 'relatorios' | 'equipe' | 'configuracoes' | 'financeiro';

export interface Profile {
  id: string;
  name: string;
  email: string;
  role: Role;
  job_title: string | null;
  phone: string | null;
  color: string;
  active: boolean;
  calendar_embed_url: string | null;
  /** Módulos liberados (ignorado para administradores). Ausente = acessos padrão. */
  permissions?: ModuleKey[] | null;
  /** Recebe o resumo diário no WhatsApp (padrão: sim). */
  wa_alerts?: boolean;
  created_at: string;
}

/** Etapa do funil de oportunidades (colunas do kanban). */
export type StageKind = 'open' | 'won' | 'lost';
export interface LeadStage {
  id: string;
  name: string;
  kind: StageKind;
  color: string;
  position: number;
}

export interface LeadSource {
  id: string;
  name: string;
  active: boolean;
  position: number;
}

/** Tipo de projeto (ex.: Arquitetura, Interiores, Arquitetura e Interiores). */
export interface ProjectType {
  id: string;
  name: string;
  description: string | null;
  color: string;
  active: boolean;
  position: number;
}

/** Tarefa modelo cadastrada nas configurações para cada tipo de projeto. */
export interface TaskTemplate {
  id: string;
  project_type_id: string;
  phase: string;
  title: string;
  /** Observações, copiadas para a tarefa. */
  description: string | null;
  duration_days: number;
  position: number;
  // Migração 20261008 (opcionais para funcionar antes dela):
  /** Itens do checklist, copiados para a tarefa (desmarcados). */
  checklist?: string[];
  /** Quem fica à frente; vazio = responsável do projeto. */
  assignee_id?: string | null;
  priority?: TaskPriority;
  estimated_hours?: number | null;
  /** Começa no mesmo dia da tarefa anterior (em paralelo). */
  start_with_previous?: boolean;
}

/** Forma de pagamento combinada ao ganhar a oportunidade. */
export interface LeadPaymentPlan {
  total: number;
  /** amount: valor digitado em R$ (fixo); value: valor final gravado ao salvar. */
  rows: Array<{ label: string; percent: number; due_date: string; amount?: number | null; value?: number }>;
  account_id: string | null;
  preset: string;
  defined_at: string;
}

export type LeadCategory = 'Residencial' | 'Comercial' | 'Corporativo' | 'Institucional' | 'Outro';

export interface Lead {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  city: string;
  state: string | null;
  area_m2: number | null;
  category: LeadCategory | null;
  project_type_id: string | null;
  source_id: string | null;
  referred_by: string | null;
  proposal_value: number | null;
  /** Forma de pagamento combinada no fechamento (migração 20261009). */
  payment_plan?: LeadPaymentPlan | null;
  stage_id: string;
  owner_id: string | null;
  position: number;
  next_contact_date: string | null;
  expected_close_date: string | null;
  lost_reason: string | null;
  notes: string | null;
  stage_changed_at: string;
  closed_at: string | null;
  client_id: string | null;
  converted_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type InteractionType = 'nota' | 'ligacao' | 'whatsapp' | 'email' | 'reuniao' | 'visita' | 'proposta';

export interface LeadInteraction {
  id: string;
  lead_id: string;
  user_id: string | null;
  type: InteractionType;
  description: string;
  happened_at: string;
  created_at: string;
}

export interface Client {
  id: string;
  name: string;
  document: string; // CPF ou CNPJ
  rg: string | null;
  birth_date: string | null;
  email: string;
  phone: string;
  profession: string | null;
  cep: string;
  street: string;
  number: string;
  complement: string | null;
  neighborhood: string;
  city: string;
  state: string;
  notes: string | null;
  lead_id: string | null;
  /** Recebe os lembretes de cobrança no WhatsApp (migração 20261021; padrão sim). */
  billing_reminders?: boolean;
  /** Portal do cliente (migração 20261027): link secreto, ativo ou não, e se mostra as parcelas. */
  portal_token?: string | null;
  portal_enabled?: boolean;
  portal_finance?: boolean;
  /** Última vez que o cliente abriu o portal. */
  portal_viewed_at?: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type ProjectStatus = 'nao_iniciado' | 'em_andamento' | 'obra' | 'pausado' | 'concluido' | 'cancelado';

export interface ProjectLink {
  id: string;
  label: string;
  url: string;
}

/** Ata de reunião do projeto. shared = aparece para o cliente no portal. */
export interface MeetingMinute {
  id: string;
  /** Data da reunião (AAAA-MM-DD). */
  date: string;
  title: string;
  participants: string | null;
  /** Assuntos tratados. */
  topics: string | null;
  decisions: string | null;
  next_steps: string | null;
  /** Link da ata em PDF (ex.: OneDrive). */
  file_url: string | null;
  shared: boolean;
  created_by: string | null;
  created_at: string;
  updated_at?: string | null;
}

/** Período em que o projeto ficou com o cliente analisando uma etapa (datas AAAA-MM-DD). */
export interface ClientWait {
  phase: string;
  started_at: string;
  ended_at: string | null;
  /**
   * Tipo do período: com o cliente analisando (padrão, sem o campo), projeto em pausa (interna,
   * só no sistema) ou pausa a pedido do cliente (aparece para ele no portal).
   */
  kind?: 'pause' | 'client_pause' | 'city';
  /**
   * Tarefa que ficou "Aguardando cliente" ou "Aguardando prefeitura" (kind = 'city'); o tempo conta
   * para a etapa dela. Sem o campo: períodos antigos.
   */
  task_id?: string;
}

export interface Project {
  id: string;
  code: string;
  name: string;
  client_id: string;
  project_type_id: string;
  status: ProjectStatus;
  /** Definido à mão (ex.: Obra): as tarefas não mudam mais o status. Falso = automático. */
  status_manual?: boolean;
  /**
   * Etapa macro mostrada na lista de projetos (ex.: "LD - Levantamento de Dados" ou "Reunião com
   * cliente"), escolhida à mão. Null = automático, a etapa atual pelas tarefas (migração 20261024).
   */
  macro_stage?: string | null;
  /** Períodos aguardando retorno do cliente (migração 20261025). */
  client_waits?: ClientWait[];
  manager_id: string | null;
  member_ids: string[];
  start_date: string;
  due_date: string | null;
  area_m2: number | null;
  site_address: string | null;
  site_city: string | null;
  description: string | null;
  notes: string | null;
  links: ProjectLink[];
  /** Atas de reunião do projeto (migração 20261028). */
  meeting_minutes?: MeetingMinute[];
  /** Pasta do cliente no OneDrive: vira o botão "Abrir arquivos do projeto" no portal (migração 20261027). */
  client_files_url?: string | null;
  /** Documentos do projeto (contrato assinado, plantas, memoriais...). */
  attachments?: FileAttachment[];
  lead_id: string | null;
  completed_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** meeting = reunião agendada com o cliente (migração 20261023000000). */
export type TaskStatus = 'todo' | 'doing' | 'meeting' | 'waiting' | 'city' | 'review' | 'paused' | 'done';
export type TaskPriority = 'baixa' | 'media' | 'alta' | 'urgente';

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface Task {
  id: string;
  project_id: string | null;
  phase: string | null;
  title: string;
  description: string | null;
  assignee_id: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  start_date: string | null;
  due_date: string | null;
  estimated_hours: number | null;
  position: number;
  checklist: ChecklistItem[];
  /** PDFs e outros arquivos da tarefa (contrato, planta, orçamento...). */
  attachments?: FileAttachment[];
  completed_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface TimeEntry {
  id: string;
  task_id: string;
  user_id: string;
  started_at: string;
  ended_at: string | null; // null = cronômetro rodando
  minutes: number;
  note: string | null;
  created_at: string;
}

export interface TaskComment {
  id: string;
  task_id: string;
  user_id: string;
  body: string;
  created_at: string;
}

/** Reunião / compromisso na agenda do escritório. */
export interface CalendarEvent {
  id: string;
  title: string;
  description: string | null;
  starts_at: string; // ISO
  ends_at: string | null; // ISO
  all_day: boolean;
  location: string | null;
  participant_ids: string[];
  project_id: string | null;
  lead_id: string | null;
  google_event_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Notification {
  id: string;
  user_id: string;
  title: string;
  body: string | null;
  link: string | null;
  read: boolean;
  created_at: string;
}

export interface ActivityLog {
  id: string;
  user_id: string | null;
  entity: 'lead' | 'client' | 'project' | 'task' | 'event' | 'user' | 'settings';
  entity_id: string | null;
  action: string;
  description: string;
  created_at: string;
}

export interface AppSettings {
  id: string; // sempre 'office'
  office_name: string;
  /** Logo do escritório (data URL de imagem). Substitui o nome na interface. */
  logo_url: string | null;
  calendar_embed_url: string | null;
  due_soon_days: number;
  lead_stale_days: number;
  project_code_prefix: string;
  /** Resumo diário no WhatsApp (migração 20261005000000). */
  wa_alerts_enabled?: boolean;
  wa_alerts_hour?: number;
  wa_alerts_tasks?: boolean;
  wa_alerts_projects?: boolean;
  wa_alerts_leads?: boolean;
  wa_alerts_weekends?: boolean;
  /** Lembretes de cobrança no WhatsApp (migração 20261021000000). */
  billing_enabled?: boolean;
  /** Dia do mês seguinte em que a folha é paga (migração 20261026). */
  payroll_day?: number;
  billing_days_before?: number;
  billing_on_due?: boolean;
  billing_days_after?: number;
  billing_hour?: number;
  billing_payment_info?: string | null;
  updated_at: string;
}

// ---------------------------------------------------------------- Financeiro
export type FinanceAccountKind = 'banco' | 'caixa' | 'cartao' | 'investimento' | 'outro';
export type FinanceKind = 'receita' | 'despesa' | 'transferencia';

export interface FinanceAccount {
  id: string;
  name: string;
  kind: FinanceAccountKind;
  opening_balance: number;
  color: string;
  active: boolean;
  position: number;
  created_at: string;
}

export interface FinanceCategory {
  id: string;
  name: string;
  kind: 'receita' | 'despesa';
  color: string;
  active: boolean;
  position: number;
  created_at: string;
}

/** Comprovante, boleto ou nota anexados a um lançamento (arquivo no Storage). */
/** Arquivo guardado no Storage (comprovante do Financeiro, PDF anexado a uma tarefa...). */
export interface FileAttachment {
  id: string;
  name: string;
  /** Caminho no bucket (finance-docs ou task-files). */
  path: string;
  size: number;
  type: string;
  uploaded_at: string;
  /** Quem anexou (anexos de tarefas). */
  uploaded_by?: string | null;
}

export type FinanceAttachment = FileAttachment;

/** Lançamento: conta a receber, conta a pagar ou transferência entre contas. */
export interface FinanceEntry {
  id: string;
  kind: FinanceKind;
  description: string;
  amount: number;
  due_date: string;
  /** Data do pagamento/recebimento; null = pendente. */
  paid_at: string | null;
  account_id: string | null;
  /** Transferências: conta de destino. */
  to_account_id: string | null;
  category_id: string | null;
  client_id: string | null;
  project_id: string | null;
  /** Parcelas/repetições do mesmo lançamento. */
  series_id: string | null;
  installment: number | null;
  installments: number | null;
  document: string | null;
  notes: string | null;
  /** Identificador da transação no extrato importado (evita importar duas vezes). Migração 20261007. */
  bank_ref?: string | null;
  /** Oportunidade que originou a parcela (fechamento com forma de pagamento). Migração 20261009. */
  lead_id?: string | null;
  /** Comprovantes e notas. Migração 20261007. */
  attachments?: FinanceAttachment[];
  /** Mês a que se refere (AAAA-MM), ex.: salário de setembro pago em outubro. Migração 20261026. */
  reference_month?: string | null;
  /** Pessoa da equipe a quem o salário é pago (folha). Migração 20261026. */
  member_id?: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Custo por hora de cada pessoa (rentabilidade dos projetos). */
export interface FinanceMemberCost {
  id: string;
  user_id: string;
  hourly_cost: number;
  updated_at: string;
}

// ---------------------------------------------------------------- Precificação
/** Etapa do projeto, quantos dias de trabalho ela leva e quem faz. */
export interface PricingStage {
  id: string;
  label: string;
  days: number;
  /** Quem faz a etapa; null = equipe (custo/hora médio). */
  assignee_id?: string | null;
  /** Custo/hora usado na etapa (da pessoa, ou a média da equipe), guardado ao escolher. */
  rate?: number | null;
  /** Arquitetura (entra no Basic e no Premium) ou Interiores (só no Premium). Sem valor: pelo nome. */
  scope?: PricingScope;
}
/** Parte do projeto: o pacote Basic é só arquitetura; o Premium soma arquitetura e interiores. */
export type PricingScope = 'arquitetura' | 'interiores';
export type PricingPackage = 'basic' | 'premium';
/** Custo fixo mensal do escritório (aluguel, salários, softwares…). */
export interface PricingFixedCost {
  id: string;
  label: string;
  value: number;
  /** Salário / pró-labore: sai do custo do dia quando a equipe entra pelo custo de cada pessoa nas etapas. */
  labor?: boolean;
}
/** Custo indireto: % sobre o preço (impostos, taxas) ou valor fixo no projeto. */
export interface PricingIndirect {
  id: string;
  label: string;
  kind: 'percent' | 'valor';
  value: number;
}
/** Adicional do projeto: visitas, presentes, terceirização… (quantidade × valor). */
export interface PricingExtra {
  id: string;
  label: string;
  qty: number;
  unit: number;
  /** Arquitetura: entra nos dois pacotes; Interiores: só no Premium. */
  scope?: PricingScope;
}
export interface PricingData {
  stages: PricingStage[];
  fixed: PricingFixedCost[];
  /** Dias úteis de trabalho por mês (divide os custos fixos). */
  work_days: number;
  /** Horas de trabalho num dia (dias da etapa × horas × custo/hora da pessoa). */
  hours_per_day?: number;
  indirect: PricingIndirect[];
  extras: PricingExtra[];
  /** Lucro desejado, em % do preço. */
  margin: number;
  /** R$/m² de referência, para comparar com o preço pelos dias. */
  ref_m2: number | null;
  /** Valor que vai na proposta (ex.: arredondado); vazio = preço sugerido. */
  final_price: number | null;
  notes: string;
  /** Projeto que segue esta precificação (previsto × realizado). Sem ele, vale a da oportunidade. */
  project_id?: string | null;
  /** Valor da proposta do pacote Basic (só arquitetura); `final_price` é o do Premium (tudo). */
  final_price_basic?: number | null;
  /** Pacote que vai para a oportunidade (padrão: Premium). */
  package?: PricingPackage;
}
/** Precificação de um projeto: pelos dias de trabalho, comparada com o m². */
export interface Pricing {
  id: string;
  name: string;
  client_name: string | null;
  lead_id: string | null;
  project_type_id: string | null;
  area_m2: number | null;
  data: PricingData;
  /** Valor da proposta (ou o sugerido), para listar e ordenar. */
  total: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Lembrete de cobrança enviado (automático pela função whatsapp-alerts ou à mão). */
export interface BillingReminderLog {
  id: string;
  entry_id: string;
  kind: 'antes' | 'no_dia' | 'depois' | 'manual';
  due_date: string;
  status: 'pendente' | 'enviado' | 'erro' | 'manual';
  detail: string | null;
  phone: string | null;
  sent_by: string | null;
  created_at: string;
}

/** Mapa tabela → tipo de linha. Usado pela camada de dados genérica. */
export interface Tables {
  profiles: Profile;
  lead_stages: LeadStage;
  lead_sources: LeadSource;
  project_types: ProjectType;
  task_templates: TaskTemplate;
  leads: Lead;
  lead_interactions: LeadInteraction;
  clients: Client;
  projects: Project;
  tasks: Task;
  time_entries: TimeEntry;
  task_comments: TaskComment;
  events: CalendarEvent;
  notifications: Notification;
  activity_log: ActivityLog;
  app_settings: AppSettings;
  finance_accounts: FinanceAccount;
  finance_categories: FinanceCategory;
  finance_entries: FinanceEntry;
  finance_member_costs: FinanceMemberCost;
  pricings: Pricing;
  billing_reminder_log: BillingReminderLog;
}

export type TableName = keyof Tables;

/** Tabelas que podem ainda não existir no banco (migração não executada): carregam vazias. */
export const OPTIONAL_TABLES: TableName[] = ['finance_accounts', 'finance_categories', 'finance_entries', 'finance_member_costs', 'pricings', 'billing_reminder_log'];

export const TABLES: TableName[] = [
  'profiles',
  'lead_stages',
  'lead_sources',
  'project_types',
  'task_templates',
  'leads',
  'lead_interactions',
  'clients',
  'projects',
  'tasks',
  'time_entries',
  'task_comments',
  'events',
  'notifications',
  'activity_log',
  'app_settings',
  'finance_accounts',
  'finance_categories',
  'finance_entries',
  'finance_member_costs',
  'pricings',
  'billing_reminder_log',
];
