-- ============================================================================
-- edu-data · 数据库建库建表脚本（MVP · SQLite 3）
-- ============================================================================
-- 目标库   ：SQLite 3.35+（本项目 MVP）；上线后按 docs/design/db/database-design.md
--            第 9 章的移植矩阵改为 MySQL 8（utf8mb4 / InnoDB）
-- 表数     ：71（既有 66 + 权限治理 5）——历史口径
-- ⚠️ 归档说明（2026-12-10）：其中 5 张权限治理表属于已删除的 RBAC 体系，
--    本脚本不再作为现行建库依据；现行业务表以 sql/edu.sql（66 表）为准。
-- 依据     ：docs/prd/PROJECT_PRD_V3.md 第 7 章、附录 B；
--            docs/design/plans/*.md（权限数据模型 / 数据权限 / 管理接口 / 客服作业 / 鉴权执行引擎）
-- 生成方式 ：由 sql/edu.sql（MySQL）机械转换 + 手工补充权限域 5 表；
--            类型映射与约束等价性见设计文档第 9 章「方言移植矩阵」
--
-- 执行：
--   sqlite3 app.db < script.sql
--   sqlite3 app.db < init_data.sql
--
-- 可重复执行：脚本先按反序 DROP，再重建。生产环境不要执行本脚本。
--
-- 方言约定（SQLite 没有的部分，一律用约定补齐）：
--   主键      BIGINT AUTO_INCREMENT        -> INTEGER PRIMARY KEY AUTOINCREMENT
--   字符串    VARCHAR(n)                   -> TEXT（SQLite 不校验长度，长度语义见文档第 4 章）
--   整数      BIGINT / INT / TINYINT        -> INTEGER
--   时间      DATETIME / DATE / TIME        -> TEXT，格式 'YYYY-MM-DD HH:MM:SS'，语义 Asia/Shanghai
--   金额      DECIMAL(12,2) / DECIMAL(8,4) -> NUMERIC（SQLite 无定点类型，精度约定见文档 5.3）
--   JSON      JSON                         -> TEXT + CHECK(json_valid(x))
--   枚举      COMMENT '枚举：a,b,c'          -> 行尾注记（BR-06：不做数据库级强约束）
--   表/列注释  COMMENT                       -> SQL 行注释（SQLite 无 COMMENT 语法）
-- ============================================================================

PRAGMA foreign_keys = OFF;   -- 建表阶段关闭：DROP 顺序与自引用外键都不受限制
BEGIN;

-- ── 清理：反序删除，保证脚本可重复执行 ──
DROP TABLE IF EXISTS `ugc_moderation_task`;
DROP TABLE IF EXISTS `risk_disposal_record`;
DROP TABLE IF EXISTS `risk_alert_event`;
DROP TABLE IF EXISTS `channel_commission_item`;
DROP TABLE IF EXISTS `channel_commission_bill`;
DROP TABLE IF EXISTS `teacher_compensation_item`;
DROP TABLE IF EXISTS `teacher_compensation_bill`;
DROP TABLE IF EXISTS `service_ticket_satisfaction_survey`;
DROP TABLE IF EXISTS `service_ticket_follow_record`;
DROP TABLE IF EXISTS `service_ticket`;
DROP TABLE IF EXISTS `cohort_review`;
DROP TABLE IF EXISTS `cohort_discussion_post`;
DROP TABLE IF EXISTS `cohort_discussion_topic`;
DROP TABLE IF EXISTS `session_exam_submission`;
DROP TABLE IF EXISTS `session_homework_submission`;
DROP TABLE IF EXISTS `session_video_play_event`;
DROP TABLE IF EXISTS `session_video_play`;
DROP TABLE IF EXISTS `session_attendance`;
DROP TABLE IF EXISTS `student_cohort_rel`;
DROP TABLE IF EXISTS `refund_request`;
DROP TABLE IF EXISTS `payment_record`;
DROP TABLE IF EXISTS `order_item`;
DROP TABLE IF EXISTS `order`;
DROP TABLE IF EXISTS `coupon_receive_record`;
DROP TABLE IF EXISTS `consultation_record`;
DROP TABLE IF EXISTS `shopping_cart_item`;
DROP TABLE IF EXISTS `series_favorite`;
DROP TABLE IF EXISTS `series_search_log`;
DROP TABLE IF EXISTS `series_visit_log`;
DROP TABLE IF EXISTS `series_exposure_log`;
DROP TABLE IF EXISTS `coupon_series_rel`;
DROP TABLE IF EXISTS `coupon_category_rel`;
DROP TABLE IF EXISTS `coupon`;
DROP TABLE IF EXISTS `session_exam_question_rel`;
DROP TABLE IF EXISTS `session_homework_question_rel`;
DROP TABLE IF EXISTS `question`;
DROP TABLE IF EXISTS `question_bank`;
DROP TABLE IF EXISTS `session_exam`;
DROP TABLE IF EXISTS `session_homework`;
DROP TABLE IF EXISTS `session_video_chapter`;
DROP TABLE IF EXISTS `session_video`;
DROP TABLE IF EXISTS `session_asset`;
DROP TABLE IF EXISTS `session_teacher_rel`;
DROP TABLE IF EXISTS `series_cohort_session`;
DROP TABLE IF EXISTS `series_cohort_course`;
DROP TABLE IF EXISTS `series_cohort`;
DROP TABLE IF EXISTS `series_category_rel`;
DROP TABLE IF EXISTS `series`;
DROP TABLE IF EXISTS `student_profile`;
DROP TABLE IF EXISTS `org_classroom`;
DROP TABLE IF EXISTS `org_department_manager`;
DROP TABLE IF EXISTS `org_campus_manager`;
DROP TABLE IF EXISTS `org_institution_manager`;
DROP TABLE IF EXISTS `staff_profile`;
DROP TABLE IF EXISTS `org_staff_role`;
DROP TABLE IF EXISTS `org_department`;
DROP TABLE IF EXISTS `org_campus`;
DROP TABLE IF EXISTS `org_institution`;
DROP TABLE IF EXISTS `sys_user`;
DROP TABLE IF EXISTS `dim_learning_goal`;
DROP TABLE IF EXISTS `dim_education_level`;
DROP TABLE IF EXISTS `dim_grade`;
DROP TABLE IF EXISTS `dim_learner_identity`;
DROP TABLE IF EXISTS `dim_question_type`;
DROP TABLE IF EXISTS `dim_course_category`;
DROP TABLE IF EXISTS `dim_channel`;
DROP TABLE IF EXISTS `sys_auth_audit_log`;
DROP TABLE IF EXISTS `sys_user_role`;
DROP TABLE IF EXISTS `sys_role_permission`;
DROP TABLE IF EXISTS `sys_permission`;
DROP TABLE IF EXISTS `sys_role`;

-- ============================================================================
-- 域 1 · 基础维度（7）
-- ============================================================================

-- dim_channel：机构招生渠道维表
CREATE TABLE `dim_channel` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    channel_category_code TEXT NOT NULL,
    channel_category_name TEXT NOT NULL,
    channel_code TEXT NOT NULL,
    channel_name TEXT NOT NULL,
    sort_no INTEGER NOT NULL DEFAULT 0,
    yn INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_dim_channel_code UNIQUE (channel_category_code, channel_code)
);

-- dim_course_category：课程分类维表
CREATE TABLE `dim_course_category` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    parent_id INTEGER NULL,
    category_code TEXT NOT NULL,
    category_name TEXT NOT NULL,
    category_level INTEGER NOT NULL,
    sort_no INTEGER NOT NULL DEFAULT 0,
    yn INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_dim_course_category_code UNIQUE (category_code),
    CONSTRAINT fk_dim_course_category_parent FOREIGN KEY (parent_id) REFERENCES dim_course_category (id)
);

-- dim_question_type：题型维表
CREATE TABLE `dim_question_type` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type_code TEXT NOT NULL,
    type_name TEXT NOT NULL,
    objective_flag INTEGER NOT NULL DEFAULT 1,  -- 枚举：0,1
    auto_marking_flag INTEGER NOT NULL DEFAULT 1,  -- 枚举：0,1
    sort_no INTEGER NOT NULL DEFAULT 0,
    yn INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_dim_question_type_code UNIQUE (type_code)
);

-- dim_learner_identity：学习者身份维表
CREATE TABLE `dim_learner_identity` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    identity_code TEXT NOT NULL,
    identity_name TEXT NOT NULL,
    sort_no INTEGER NOT NULL DEFAULT 0,
    yn INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_dim_learner_identity_code UNIQUE (identity_code)
);

-- dim_grade：学业层级维表
CREATE TABLE `dim_grade` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    parent_id INTEGER NULL,
    grade_code TEXT NOT NULL,
    grade_name TEXT NOT NULL,
    grade_type TEXT NOT NULL,  -- 枚举：stage,grade
    sort_no INTEGER NOT NULL DEFAULT 0,
    yn INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_dim_grade_code UNIQUE (grade_code),
    CONSTRAINT fk_dim_grade_parent FOREIGN KEY (parent_id) REFERENCES dim_grade (id)
);

-- dim_education_level：学历层次维表
CREATE TABLE `dim_education_level` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    level_code TEXT NOT NULL,
    level_name TEXT NOT NULL,
    sort_no INTEGER NOT NULL DEFAULT 0,
    yn INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_dim_education_level_code UNIQUE (level_code)
);

-- dim_learning_goal：学习目标维表
CREATE TABLE `dim_learning_goal` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    goal_code TEXT NOT NULL,
    goal_name TEXT NOT NULL,
    sort_no INTEGER NOT NULL DEFAULT 0,
    yn INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_dim_learning_goal_code UNIQUE (goal_code)
);

-- ============================================================================
-- 域 2 · 用户与组织（11）
-- ============================================================================

-- sys_user：平台账号主表
CREATE TABLE `sys_user` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nickname TEXT NOT NULL,
    real_name TEXT NULL,
    mobile TEXT NULL,
    email TEXT NULL,
    gender TEXT NULL,
    avatar_url TEXT NULL,
    birthday TEXT NULL,
    yn INTEGER NOT NULL DEFAULT 1,
    last_login_at TEXT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_sys_user_mobile UNIQUE (mobile),
    CONSTRAINT uk_sys_user_email UNIQUE (email)
);

-- org_institution：机构主表
CREATE TABLE `org_institution` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    institution_code TEXT NOT NULL,
    institution_name TEXT NOT NULL,
    institution_type TEXT NOT NULL,  -- 枚举：training_center,school,education_brand,enterprise_academy
    province TEXT NULL,
    city TEXT NULL,
    district TEXT NULL,
    address TEXT NULL,
    yn INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_org_institution_code UNIQUE (institution_code)
);

-- org_campus：校区表
CREATE TABLE `org_campus` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    institution_id INTEGER NOT NULL,
    campus_code TEXT NOT NULL,
    campus_name TEXT NOT NULL,
    province TEXT NULL,
    city TEXT NULL,
    district TEXT NULL,
    address TEXT NULL,
    yn INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_org_campus_code UNIQUE (institution_id, campus_code),
    CONSTRAINT fk_org_campus_institution FOREIGN KEY (institution_id) REFERENCES org_institution (id)
);

-- org_department：部门表
CREATE TABLE `org_department` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    institution_id INTEGER NOT NULL,
    campus_id INTEGER NULL,
    parent_id INTEGER NULL,
    dept_code TEXT NOT NULL,
    dept_name TEXT NOT NULL,
    sort_no INTEGER NOT NULL DEFAULT 0,
    yn INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_org_department_code UNIQUE (institution_id, dept_code),
    CONSTRAINT fk_org_department_institution FOREIGN KEY (institution_id) REFERENCES org_institution (id),
    CONSTRAINT fk_org_department_campus FOREIGN KEY (campus_id) REFERENCES org_campus (id),
    CONSTRAINT fk_org_department_parent FOREIGN KEY (parent_id) REFERENCES org_department (id)
);

-- org_staff_role：机构职员角色表
CREATE TABLE `org_staff_role` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    institution_id INTEGER NOT NULL,
    role_code TEXT NOT NULL,
    role_name TEXT NOT NULL,
    role_category TEXT NOT NULL,  -- 枚举：teacher,academic,sales,operations,service,management
    sort_no INTEGER NOT NULL DEFAULT 0,
    yn INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_org_staff_role_code UNIQUE (institution_id, role_code),
    CONSTRAINT fk_org_staff_role_institution FOREIGN KEY (institution_id) REFERENCES org_institution (id)
);

-- staff_profile：职员档案表
CREATE TABLE `staff_profile` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    institution_id INTEGER NOT NULL,
    campus_id INTEGER NULL,
    dept_id INTEGER NULL,
    staff_no TEXT NOT NULL,
    staff_role_id INTEGER NOT NULL,
    teacher_intro TEXT NULL,
    yn INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_staff_profile_no UNIQUE (institution_id, staff_no),
    CONSTRAINT uk_staff_profile_user UNIQUE (institution_id, user_id),
    CONSTRAINT fk_staff_profile_user FOREIGN KEY (user_id) REFERENCES sys_user (id),
    CONSTRAINT fk_staff_profile_institution FOREIGN KEY (institution_id) REFERENCES org_institution (id),
    CONSTRAINT fk_staff_profile_campus FOREIGN KEY (campus_id) REFERENCES org_campus (id),
    CONSTRAINT fk_staff_profile_dept FOREIGN KEY (dept_id) REFERENCES org_department (id),
    CONSTRAINT fk_staff_profile_role FOREIGN KEY (staff_role_id) REFERENCES org_staff_role (id)
);

-- org_institution_manager：机构负责人表
CREATE TABLE `org_institution_manager` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    institution_id INTEGER NOT NULL,
    staff_id INTEGER NOT NULL,
    yn INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_org_institution_manager_institution UNIQUE (institution_id),
    CONSTRAINT fk_org_institution_manager_institution FOREIGN KEY (institution_id) REFERENCES org_institution (id),
    CONSTRAINT fk_org_institution_manager_staff FOREIGN KEY (staff_id) REFERENCES staff_profile (id)
);

-- org_campus_manager：校区负责人表
CREATE TABLE `org_campus_manager` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    campus_id INTEGER NOT NULL,
    staff_id INTEGER NOT NULL,
    yn INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_org_campus_manager_campus UNIQUE (campus_id),
    CONSTRAINT fk_org_campus_manager_campus FOREIGN KEY (campus_id) REFERENCES org_campus (id),
    CONSTRAINT fk_org_campus_manager_staff FOREIGN KEY (staff_id) REFERENCES staff_profile (id)
);

-- org_department_manager：部门负责人表
CREATE TABLE `org_department_manager` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    department_id INTEGER NOT NULL,
    staff_id INTEGER NOT NULL,
    yn INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_org_department_manager_department UNIQUE (department_id),
    CONSTRAINT fk_org_department_manager_department FOREIGN KEY (department_id) REFERENCES org_department (id),
    CONSTRAINT fk_org_department_manager_staff FOREIGN KEY (staff_id) REFERENCES staff_profile (id)
);

-- org_classroom：教室资源表
CREATE TABLE `org_classroom` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    institution_id INTEGER NOT NULL,
    campus_id INTEGER NULL,
    room_code TEXT NOT NULL,
    room_name TEXT NOT NULL,
    room_type TEXT NOT NULL,  -- 枚举：physical,live
    max_capacity INTEGER NULL,
    yn INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_org_classroom_code UNIQUE (institution_id, room_code),
    CONSTRAINT fk_org_classroom_institution FOREIGN KEY (institution_id) REFERENCES org_institution (id),
    CONSTRAINT fk_org_classroom_campus FOREIGN KEY (campus_id) REFERENCES org_campus (id)
);

-- student_profile：学员档案表
CREATE TABLE `student_profile` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    learner_identity_id INTEGER NOT NULL,
    learning_goal_id INTEGER NOT NULL,
    education_level_id INTEGER NULL,
    grade_id INTEGER NULL,
    school_name TEXT NULL,
    entrance_year INTEGER NULL,
    industry_name TEXT NULL,
    job_role_name TEXT NULL,
    career_stage TEXT NULL,
    years_of_experience INTEGER NULL,
    profile_note TEXT NULL,
    yn INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_student_profile_user UNIQUE (user_id),
    CONSTRAINT fk_student_profile_user FOREIGN KEY (user_id) REFERENCES sys_user (id),
    CONSTRAINT fk_student_profile_identity FOREIGN KEY (learner_identity_id) REFERENCES dim_learner_identity (id),
    CONSTRAINT fk_student_profile_goal FOREIGN KEY (learning_goal_id) REFERENCES dim_learning_goal (id),
    CONSTRAINT fk_student_profile_education FOREIGN KEY (education_level_id) REFERENCES dim_education_level (id),
    CONSTRAINT fk_student_profile_grade FOREIGN KEY (grade_id) REFERENCES dim_grade (id)
);

-- ============================================================================
-- 域 3 · 课程供给（11）
-- ============================================================================

-- series：课程系列主表
CREATE TABLE `series` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    institution_id INTEGER NOT NULL,
    delivery_mode TEXT NOT NULL,  -- 枚举：online_live,online_recorded,offline_face_to_face
    series_code TEXT NOT NULL,
    series_name TEXT NOT NULL,
    description TEXT NULL,
    cover_url TEXT NULL,
    target_learner_identity_codes TEXT NULL CHECK (target_learner_identity_codes IS NULL OR json_valid(target_learner_identity_codes)),
    target_learning_goal_codes TEXT NULL CHECK (target_learning_goal_codes IS NULL OR json_valid(target_learning_goal_codes)),
    target_grade_codes TEXT NULL CHECK (target_grade_codes IS NULL OR json_valid(target_grade_codes)),
    sale_status TEXT NOT NULL,  -- 枚举：draft,on_sale,off_sale
    created_by INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_series_code UNIQUE (institution_id, series_code),
    CONSTRAINT fk_series_institution FOREIGN KEY (institution_id) REFERENCES org_institution (id),
    CONSTRAINT fk_series_created_by FOREIGN KEY (created_by) REFERENCES sys_user (id)
);

-- series_category_rel：课程系列分类关系表
CREATE TABLE `series_category_rel` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    series_id INTEGER NOT NULL,
    category_id INTEGER NOT NULL,
    sort_no INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_series_category_rel UNIQUE (series_id, category_id),
    CONSTRAINT fk_series_category_rel_series FOREIGN KEY (series_id) REFERENCES series (id),
    CONSTRAINT fk_series_category_rel_category FOREIGN KEY (category_id) REFERENCES dim_course_category (id)
);

-- series_cohort：班次主表
CREATE TABLE `series_cohort` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    institution_id INTEGER NOT NULL,
    series_id INTEGER NOT NULL,
    campus_id INTEGER NULL,
    head_teacher_id INTEGER NOT NULL,
    cohort_code TEXT NOT NULL,
    cohort_name TEXT NOT NULL,
    sale_price NUMERIC NOT NULL,  -- 班次售价
    max_student_count INTEGER NOT NULL,
    current_student_count INTEGER NOT NULL DEFAULT 0,
    yn INTEGER NOT NULL DEFAULT 1,
    start_date TEXT NOT NULL,
    end_date TEXT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_series_cohort_code UNIQUE (institution_id, cohort_code),
    CONSTRAINT fk_series_cohort_institution FOREIGN KEY (institution_id) REFERENCES org_institution (id),
    CONSTRAINT fk_series_cohort_series FOREIGN KEY (series_id) REFERENCES series (id),
    CONSTRAINT fk_series_cohort_campus FOREIGN KEY (campus_id) REFERENCES org_campus (id),
    CONSTRAINT fk_series_cohort_teacher FOREIGN KEY (head_teacher_id) REFERENCES staff_profile (id)
);

-- series_cohort_course：班次课程模块表
CREATE TABLE `series_cohort_course` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cohort_id INTEGER NOT NULL,
    module_code TEXT NOT NULL,
    module_name TEXT NOT NULL,
    description TEXT NULL,
    lesson_count INTEGER NOT NULL,
    total_hours NUMERIC NOT NULL,
    stage_no INTEGER NOT NULL,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_series_cohort_course_stage UNIQUE (cohort_id, stage_no),
    CONSTRAINT uk_series_cohort_course_module UNIQUE (cohort_id, module_code),
    CONSTRAINT fk_series_cohort_course_cohort FOREIGN KEY (cohort_id) REFERENCES series_cohort (id)
);

-- series_cohort_session：课次主表
CREATE TABLE `series_cohort_session` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    series_cohort_course_id INTEGER NOT NULL,
    room_id INTEGER NULL,
    session_no INTEGER NOT NULL,
    session_title TEXT NOT NULL,
    teaching_status TEXT NOT NULL,  -- 枚举：scheduled,in_progress,completed,cancelled
    checkin_required INTEGER NOT NULL DEFAULT 0,  -- 枚举：0,1
    teaching_date TEXT NOT NULL,
    start_time TEXT NULL,
    end_time TEXT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_series_cohort_session_no UNIQUE ( series_cohort_course_id, session_no ),
    CONSTRAINT fk_series_cohort_session_course FOREIGN KEY (series_cohort_course_id) REFERENCES series_cohort_course (id),
    CONSTRAINT fk_series_cohort_session_room FOREIGN KEY (room_id) REFERENCES org_classroom (id)
);

-- session_teacher_rel：课次教师关系表
CREATE TABLE `session_teacher_rel` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL,
    teacher_id INTEGER NOT NULL,
    sort_no INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_session_teacher_rel UNIQUE (session_id, teacher_id),
    CONSTRAINT fk_session_teacher_rel_session FOREIGN KEY (session_id) REFERENCES series_cohort_session (id),
    CONSTRAINT fk_session_teacher_rel_teacher FOREIGN KEY (teacher_id) REFERENCES staff_profile (id)
);

-- session_asset：课次资源表
CREATE TABLE `session_asset` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL,
    asset_code TEXT NOT NULL,
    asset_name TEXT NOT NULL,
    file_type TEXT NOT NULL,
    material_category TEXT NOT NULL,  -- 枚举：video,handout,exercise,reference,image
    sort_no INTEGER NOT NULL DEFAULT 0,
    access_scope TEXT NOT NULL,  -- 枚举：public,trial,enrolled_only,internal_only
    file_url TEXT NOT NULL,
    file_size INTEGER NULL,
    uploader_user_id INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_session_asset_code UNIQUE (session_id, asset_code),
    CONSTRAINT fk_session_asset_session FOREIGN KEY (session_id) REFERENCES series_cohort_session (id),
    CONSTRAINT fk_session_asset_uploader FOREIGN KEY (uploader_user_id) REFERENCES sys_user (id)
);

-- session_video：课次视频表
CREATE TABLE `session_video` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    asset_id INTEGER NOT NULL,
    video_code TEXT NOT NULL,
    video_title TEXT NOT NULL,
    cover_url TEXT NULL,
    duration_seconds INTEGER NOT NULL,
    resolution_label TEXT NULL,
    bitrate_kbps INTEGER NOT NULL,
    transcode_status TEXT NOT NULL,  -- 枚举：pending,in_progress,completed,failed
    review_status TEXT NOT NULL,  -- 枚举：pending,approved,rejected
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_session_video_code UNIQUE (asset_id, video_code),
    CONSTRAINT fk_session_video_asset FOREIGN KEY (asset_id) REFERENCES session_asset (id)
);

-- session_video_chapter：课次视频章节表
CREATE TABLE `session_video_chapter` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    video_id INTEGER NOT NULL,
    chapter_no INTEGER NOT NULL,
    chapter_title TEXT NOT NULL,
    start_second INTEGER NOT NULL,
    end_second INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_session_video_chapter_no UNIQUE (video_id, chapter_no),
    CONSTRAINT fk_session_video_chapter_video FOREIGN KEY (video_id) REFERENCES session_video (id)
);

-- session_homework：课次作业表
CREATE TABLE `session_homework` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL,
    homework_code TEXT NOT NULL,
    homework_name TEXT NOT NULL,
    created_by INTEGER NOT NULL,
    due_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_session_homework_code UNIQUE (session_id, homework_code),
    CONSTRAINT fk_session_homework_session FOREIGN KEY (session_id) REFERENCES series_cohort_session (id),
    CONSTRAINT fk_session_homework_created_by FOREIGN KEY (created_by) REFERENCES staff_profile (id)
);

-- session_exam：课次考试表
CREATE TABLE `session_exam` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL,
    exam_code TEXT NOT NULL,
    exam_name TEXT NOT NULL,
    total_score NUMERIC NOT NULL,
    pass_score NUMERIC NOT NULL,
    publish_status TEXT NOT NULL,  -- 枚举：draft,published,closed
    created_by INTEGER NOT NULL,
    duration_minutes INTEGER NOT NULL,
    window_start_at TEXT NOT NULL,
    deadline_at TEXT NOT NULL,
    publish_at TEXT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_session_exam_code UNIQUE (session_id, exam_code),
    CONSTRAINT fk_session_exam_session FOREIGN KEY (session_id) REFERENCES series_cohort_session (id),
    CONSTRAINT fk_session_exam_created_by FOREIGN KEY (created_by) REFERENCES staff_profile (id)
);

-- ============================================================================
-- 域 4 · 题库（4）
-- ============================================================================

-- question_bank：题库主表
CREATE TABLE `question_bank` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    institution_id INTEGER NOT NULL,
    category_id INTEGER NOT NULL,
    bank_code TEXT NOT NULL,
    bank_name TEXT NOT NULL,
    yn INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_question_bank_code UNIQUE (institution_id, bank_code),
    CONSTRAINT fk_question_bank_institution FOREIGN KEY (institution_id) REFERENCES org_institution (id),
    CONSTRAINT fk_question_bank_category FOREIGN KEY (category_id) REFERENCES dim_course_category (id)
);

-- question：题目主表
CREATE TABLE `question` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bank_id INTEGER NOT NULL,
    question_code TEXT NOT NULL,
    question_type_id INTEGER NOT NULL,
    stem TEXT NOT NULL,
    options_json TEXT NULL CHECK (options_json IS NULL OR json_valid(options_json)),
    answer_text TEXT NOT NULL,
    analysis_text TEXT NULL,
    yn INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_question_code UNIQUE (bank_id, question_code),
    CONSTRAINT fk_question_bank FOREIGN KEY (bank_id) REFERENCES question_bank (id),
    CONSTRAINT fk_question_type FOREIGN KEY (question_type_id) REFERENCES dim_question_type (id)
);

-- session_homework_question_rel：作业题目关系表
CREATE TABLE `session_homework_question_rel` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    homework_id INTEGER NOT NULL,
    question_id INTEGER NOT NULL,
    sort_no INTEGER NOT NULL,
    score NUMERIC NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_session_homework_question_rel UNIQUE (homework_id, question_id),
    CONSTRAINT uk_session_homework_question_sort UNIQUE (homework_id, sort_no),
    CONSTRAINT fk_session_homework_question_rel_homework FOREIGN KEY (homework_id) REFERENCES session_homework (id),
    CONSTRAINT fk_session_homework_question_rel_question FOREIGN KEY (question_id) REFERENCES `question` (id)
);

-- session_exam_question_rel：考试题目关系表
CREATE TABLE `session_exam_question_rel` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    exam_id INTEGER NOT NULL,
    question_id INTEGER NOT NULL,
    sort_no INTEGER NOT NULL,
    score NUMERIC NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_session_exam_question_rel UNIQUE (exam_id, question_id),
    CONSTRAINT uk_session_exam_question_sort UNIQUE (exam_id, sort_no),
    CONSTRAINT fk_session_exam_question_rel_exam FOREIGN KEY (exam_id) REFERENCES session_exam (id),
    CONSTRAINT fk_session_exam_question_rel_question FOREIGN KEY (question_id) REFERENCES `question` (id)
);

-- ============================================================================
-- 域 5 · 营销与转化（10）
-- ============================================================================

-- coupon：优惠券主表
CREATE TABLE `coupon` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    institution_id INTEGER NULL,
    issuer_scope TEXT NOT NULL,  -- 枚举：platform,institution
    coupon_code TEXT NOT NULL,
    coupon_name TEXT NOT NULL,
    coupon_type TEXT NOT NULL,  -- 枚举：cash,discount,trial,gift
    discount_amount NUMERIC NULL,
    discount_rate NUMERIC NULL,
    threshold_amount NUMERIC NOT NULL DEFAULT 0,
    total_count INTEGER NOT NULL,
    per_user_limit INTEGER NOT NULL DEFAULT 1,
    receive_count INTEGER NOT NULL DEFAULT 0,
    used_count INTEGER NOT NULL DEFAULT 0,
    yn INTEGER NOT NULL DEFAULT 1,
    valid_from TEXT NOT NULL,
    valid_to TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_coupon_code UNIQUE (coupon_code),
    CONSTRAINT fk_coupon_institution FOREIGN KEY (institution_id) REFERENCES org_institution (id)
);

-- coupon_category_rel：优惠券分类适用范围关系表
CREATE TABLE `coupon_category_rel` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    coupon_id INTEGER NOT NULL,
    category_id INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_coupon_category_rel UNIQUE (coupon_id, category_id),
    CONSTRAINT fk_coupon_category_rel_coupon FOREIGN KEY (coupon_id) REFERENCES coupon (id),
    CONSTRAINT fk_coupon_category_rel_category FOREIGN KEY (category_id) REFERENCES dim_course_category (id)
);

-- coupon_series_rel：优惠券课程系列适用范围关系表
CREATE TABLE `coupon_series_rel` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    coupon_id INTEGER NOT NULL,
    series_id INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_coupon_series_rel UNIQUE (coupon_id, series_id),
    CONSTRAINT fk_coupon_series_rel_coupon FOREIGN KEY (coupon_id) REFERENCES coupon (id),
    CONSTRAINT fk_coupon_series_rel_series FOREIGN KEY (series_id) REFERENCES series (id)
);

-- series_exposure_log：课程系列曝光日志表
CREATE TABLE `series_exposure_log` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    series_id INTEGER NOT NULL,
    exposure_scene TEXT NOT NULL,  -- 枚举：recommendation,search,activity,category,learning_center
    position_no INTEGER NOT NULL,
    device_type TEXT NULL,
    exposed_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    CONSTRAINT fk_series_exposure_log_user FOREIGN KEY (user_id) REFERENCES sys_user (id),
    CONSTRAINT fk_series_exposure_log_series FOREIGN KEY (series_id) REFERENCES series (id)
);

-- series_visit_log：课程系列访问日志表
CREATE TABLE `series_visit_log` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    series_id INTEGER NOT NULL,
    ref_exposure_id INTEGER NULL,
    visit_source TEXT NOT NULL,  -- 枚举：recommendation,search_result,activity_page,favorite_list,shopping_cart,direct_access
    stay_seconds INTEGER NOT NULL DEFAULT 0,
    enter_at TEXT NOT NULL,
    leave_at TEXT NULL,
    created_at TEXT NOT NULL,
    CONSTRAINT fk_series_visit_log_user FOREIGN KEY (user_id) REFERENCES sys_user (id),
    CONSTRAINT fk_series_visit_log_series FOREIGN KEY (series_id) REFERENCES series (id),
    CONSTRAINT fk_series_visit_log_exposure FOREIGN KEY (ref_exposure_id) REFERENCES series_exposure_log (id)
);

-- series_search_log：课程搜索日志表
CREATE TABLE `series_search_log` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    keyword_text TEXT NOT NULL,
    search_source TEXT NOT NULL,  -- 枚举：home_page,course_list_page,category_page,learning_center
    result_count INTEGER NOT NULL DEFAULT 0,
    clicked_series_id INTEGER NULL,
    searched_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    CONSTRAINT fk_series_search_log_user FOREIGN KEY (user_id) REFERENCES sys_user (id),
    CONSTRAINT fk_series_search_log_series FOREIGN KEY (clicked_series_id) REFERENCES series (id)
);

-- series_favorite：课程系列收藏表
CREATE TABLE `series_favorite` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    series_id INTEGER NOT NULL,
    favorite_source TEXT NOT NULL,  -- 枚举：series_detail,search_result,recommendation,activity_page
    yn INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_series_favorite UNIQUE (user_id, series_id),
    CONSTRAINT fk_series_favorite_user FOREIGN KEY (user_id) REFERENCES sys_user (id),
    CONSTRAINT fk_series_favorite_series FOREIGN KEY (series_id) REFERENCES series (id)
);

-- shopping_cart_item：购物车明细表
CREATE TABLE `shopping_cart_item` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    cohort_id INTEGER NOT NULL,
    unit_price NUMERIC NOT NULL,
    cart_source TEXT NOT NULL,  -- 枚举：series_detail,search_result,recommendation,activity_page
    added_at TEXT NOT NULL,
    removed_at TEXT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_shopping_cart_item UNIQUE (user_id, cohort_id),
    CONSTRAINT fk_shopping_cart_item_user FOREIGN KEY (user_id) REFERENCES sys_user (id),
    CONSTRAINT fk_shopping_cart_item_cohort FOREIGN KEY (cohort_id) REFERENCES series_cohort (id)
);

-- consultation_record：咨询记录表
CREATE TABLE `consultation_record` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    cohort_id INTEGER NOT NULL,
    consultant_user_id INTEGER NOT NULL,
    source_channel_id INTEGER NOT NULL,
    consult_channel TEXT NOT NULL,  -- 枚举：phone,online_chat,wechat,offline_visit
    contact_mobile TEXT NOT NULL,
    consult_content TEXT NULL,
    consulted_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT fk_consultation_user FOREIGN KEY (user_id) REFERENCES sys_user (id),
    CONSTRAINT fk_consultation_cohort FOREIGN KEY (cohort_id) REFERENCES series_cohort (id),
    CONSTRAINT fk_consultation_consultant FOREIGN KEY (consultant_user_id) REFERENCES sys_user (id),
    CONSTRAINT fk_consultation_source_channel FOREIGN KEY (source_channel_id) REFERENCES dim_channel (id)
);

-- coupon_receive_record：领券记录表
CREATE TABLE `coupon_receive_record` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    coupon_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    receive_no TEXT NOT NULL,
    receive_source TEXT NOT NULL,  -- 枚举：coupon_center,activity_page,series_detail,order_settlement,consultation
    receive_status TEXT NOT NULL,  -- 枚举：unused,used,expired
    yn INTEGER NOT NULL DEFAULT 1,
    received_at TEXT NOT NULL,
    used_at TEXT NULL,
    expired_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_coupon_receive_record_no UNIQUE (receive_no),
    CONSTRAINT fk_coupon_receive_record_coupon FOREIGN KEY (coupon_id) REFERENCES coupon (id),
    CONSTRAINT fk_coupon_receive_record_user FOREIGN KEY (user_id) REFERENCES sys_user (id)
);

-- ============================================================================
-- 域 6 · 交易（4）
-- ============================================================================

-- order：订单主表
CREATE TABLE `order` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    institution_id INTEGER NOT NULL,
    order_no TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    student_id INTEGER NOT NULL,
    coupon_receive_record_id INTEGER NULL,
    order_source_channel_id INTEGER NULL,
    order_status TEXT NOT NULL,  -- 枚举：pending,paid,completed,cancelled,partial_refunded,refunded
    total_amount NUMERIC NOT NULL,
    discount_amount NUMERIC NOT NULL DEFAULT 0,
    payable_amount NUMERIC NOT NULL,
    paid_amount NUMERIC NULL,
    refund_amount NUMERIC NULL,
    remark TEXT NULL,
    paid_at TEXT NULL,
    cancel_at TEXT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_order_no UNIQUE (institution_id, order_no),
    CONSTRAINT fk_order_institution FOREIGN KEY (institution_id) REFERENCES org_institution (id),
    CONSTRAINT fk_order_user FOREIGN KEY (user_id) REFERENCES sys_user (id),
    CONSTRAINT fk_order_student FOREIGN KEY (student_id) REFERENCES student_profile (id),
    CONSTRAINT fk_order_coupon_receive_record FOREIGN KEY (coupon_receive_record_id) REFERENCES coupon_receive_record (id),
    CONSTRAINT fk_order_source_channel FOREIGN KEY (order_source_channel_id) REFERENCES dim_channel (id)
);

-- order_item：订单明细表
CREATE TABLE `order_item` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    institution_id INTEGER NOT NULL,
    order_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    student_id INTEGER NOT NULL,
    cohort_id INTEGER NOT NULL,
    order_item_status TEXT NOT NULL,  -- 枚举：pending,paid,completed,cancelled,refunded
    item_name TEXT NOT NULL,
    unit_price NUMERIC NOT NULL,
    discount_amount NUMERIC NOT NULL DEFAULT 0,
    payable_amount NUMERIC NOT NULL,
    service_period_days INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT fk_order_item_institution FOREIGN KEY (institution_id) REFERENCES org_institution (id),
    CONSTRAINT fk_order_item_order FOREIGN KEY (order_id) REFERENCES `order` (id),
    CONSTRAINT fk_order_item_user FOREIGN KEY (user_id) REFERENCES sys_user (id),
    CONSTRAINT fk_order_item_student FOREIGN KEY (student_id) REFERENCES student_profile (id),
    CONSTRAINT fk_order_item_cohort FOREIGN KEY (cohort_id) REFERENCES series_cohort (id)
);

-- payment_record：支付记录表
CREATE TABLE `payment_record` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    institution_id INTEGER NOT NULL,
    order_id INTEGER NOT NULL,
    payment_no TEXT NOT NULL,
    payment_channel TEXT NOT NULL,  -- 枚举：wechat_pay,alipay,bank_card,offline_transfer,public_account,campus_cashier
    payment_status TEXT NOT NULL,  -- 枚举：pending,paid,failed,closed,partial_refunded,refunded
    amount NUMERIC NOT NULL,
    third_party_trade_no TEXT NULL,
    refund_amount NUMERIC NULL,
    paid_at TEXT NULL,
    refund_at TEXT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_payment_record_no UNIQUE (institution_id, payment_no),
    CONSTRAINT fk_payment_record_institution FOREIGN KEY (institution_id) REFERENCES org_institution (id),
    CONSTRAINT fk_payment_record_order FOREIGN KEY (order_id) REFERENCES `order` (id)
);

-- refund_request：退款申请表
CREATE TABLE `refund_request` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    institution_id INTEGER NOT NULL,
    refund_no TEXT NOT NULL,
    order_id INTEGER NOT NULL,
    order_item_id INTEGER NOT NULL,
    payment_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    student_id INTEGER NOT NULL,
    refund_type TEXT NOT NULL,  -- 枚举：personal_reason,course_unsatisfied,schedule_conflict,duplicate_purchase
    refund_reason TEXT NOT NULL,
    refund_status TEXT NOT NULL,  -- 枚举：pending,approved,rejected,refunded
    apply_amount NUMERIC NOT NULL,
    approved_amount NUMERIC NULL,
    approver_user_id INTEGER NULL,
    remark TEXT NULL,
    yn INTEGER NOT NULL DEFAULT 1,
    applied_at TEXT NOT NULL,
    approved_at TEXT NULL,
    refunded_at TEXT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_refund_request_no UNIQUE (institution_id, refund_no),
    CONSTRAINT fk_refund_request_institution FOREIGN KEY (institution_id) REFERENCES org_institution (id),
    CONSTRAINT fk_refund_request_order FOREIGN KEY (order_id) REFERENCES `order` (id),
    CONSTRAINT fk_refund_request_order_item FOREIGN KEY (order_item_id) REFERENCES order_item (id),
    CONSTRAINT fk_refund_request_payment FOREIGN KEY (payment_id) REFERENCES payment_record (id),
    CONSTRAINT fk_refund_request_user FOREIGN KEY (user_id) REFERENCES sys_user (id),
    CONSTRAINT fk_refund_request_student FOREIGN KEY (student_id) REFERENCES student_profile (id),
    CONSTRAINT fk_refund_request_approver FOREIGN KEY (approver_user_id) REFERENCES sys_user (id)
);

-- ============================================================================
-- 域 7 · 履约（1）
-- ============================================================================

-- student_cohort_rel：学员班次关系表
CREATE TABLE `student_cohort_rel` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    institution_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    student_id INTEGER NOT NULL,
    cohort_id INTEGER NOT NULL,
    order_item_id INTEGER NOT NULL,
    enroll_status TEXT NOT NULL,  -- 枚举：active,completed,cancelled,refunded
    enroll_at TEXT NOT NULL,
    completed_at TEXT NULL,
    cancelled_at TEXT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_student_cohort_rel_order_item UNIQUE (order_item_id),
    CONSTRAINT uk_student_cohort_rel_student_cohort UNIQUE (student_id, cohort_id),
    CONSTRAINT fk_student_cohort_rel_institution FOREIGN KEY (institution_id) REFERENCES org_institution (id),
    CONSTRAINT fk_student_cohort_rel_user FOREIGN KEY (user_id) REFERENCES sys_user (id),
    CONSTRAINT fk_student_cohort_rel_student FOREIGN KEY (student_id) REFERENCES student_profile (id),
    CONSTRAINT fk_student_cohort_rel_cohort FOREIGN KEY (cohort_id) REFERENCES series_cohort (id),
    CONSTRAINT fk_student_cohort_rel_order_item FOREIGN KEY (order_item_id) REFERENCES order_item (id)
);

-- ============================================================================
-- 域 8 · 学习过程（5）
-- ============================================================================

-- session_attendance：课次考勤表
CREATE TABLE `session_attendance` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    institution_id INTEGER NOT NULL,
    session_id INTEGER NOT NULL,
    cohort_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    student_id INTEGER NOT NULL,
    attendance_status TEXT NOT NULL,  -- 枚举：pending,present,absent,leave,late
    leave_type TEXT NULL,
    remark TEXT NULL,
    checkin_time TEXT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_session_attendance UNIQUE (session_id, student_id),
    CONSTRAINT fk_session_attendance_institution FOREIGN KEY (institution_id) REFERENCES org_institution (id),
    CONSTRAINT fk_session_attendance_session FOREIGN KEY (session_id) REFERENCES series_cohort_session (id),
    CONSTRAINT fk_session_attendance_cohort FOREIGN KEY (cohort_id) REFERENCES series_cohort (id),
    CONSTRAINT fk_session_attendance_user FOREIGN KEY (user_id) REFERENCES sys_user (id),
    CONSTRAINT fk_session_attendance_student FOREIGN KEY (student_id) REFERENCES student_profile (id)
);

-- session_video_play：视频播放会话表
CREATE TABLE `session_video_play` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    institution_id INTEGER NOT NULL,
    video_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    student_id INTEGER NOT NULL,
    play_session_no TEXT NOT NULL,
    device_type TEXT NOT NULL,  -- 枚举：mobile,tablet,desktop
    client_type TEXT NOT NULL,  -- 枚举：app,h5,pc_web,mini_program
    device_os TEXT NOT NULL,  -- 枚举：ios,android,windows,macos,linux,harmonyos,unknown
    last_position_seconds INTEGER NOT NULL DEFAULT 0,
    progress_percent NUMERIC NOT NULL DEFAULT 0,
    completed_flag INTEGER NOT NULL DEFAULT 0,  -- 枚举：0,1
    exit_reason TEXT NULL,
    watched_seconds INTEGER NOT NULL DEFAULT 0,
    started_at TEXT NOT NULL,
    ended_at TEXT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_session_video_play_no UNIQUE (institution_id, play_session_no),
    CONSTRAINT fk_session_video_play_institution FOREIGN KEY (institution_id) REFERENCES org_institution (id),
    CONSTRAINT fk_session_video_play_video FOREIGN KEY (video_id) REFERENCES session_video (id),
    CONSTRAINT fk_session_video_play_user FOREIGN KEY (user_id) REFERENCES sys_user (id),
    CONSTRAINT fk_session_video_play_student FOREIGN KEY (student_id) REFERENCES student_profile (id)
);

-- session_video_play_event：视频播放事件表
CREATE TABLE `session_video_play_event` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    play_session_id INTEGER NOT NULL,
    event_type TEXT NOT NULL,  -- 枚举：play,pause,resume,seek,complete,exit
    position_seconds INTEGER NOT NULL,
    playback_rate NUMERIC NOT NULL,
    network_type TEXT NOT NULL,  -- 枚举：wifi,mobile_5g,mobile_4g,mobile_3g,ethernet,offline,unknown
    event_payload TEXT NULL CHECK (event_payload IS NULL OR json_valid(event_payload)),
    event_time TEXT NOT NULL,
    created_at TEXT NOT NULL,
    CONSTRAINT fk_session_video_play_event_session FOREIGN KEY (play_session_id) REFERENCES session_video_play (id)
);

-- session_homework_submission：作业提交表
CREATE TABLE `session_homework_submission` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    institution_id INTEGER NOT NULL,
    homework_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    student_id INTEGER NOT NULL,
    session_id INTEGER NOT NULL,
    submit_no TEXT NOT NULL,
    submit_status TEXT NOT NULL,  -- 枚举：submitted,expired_unsubmitted
    total_score NUMERIC NULL,
    correction_status TEXT NOT NULL,  -- 枚举：pending,corrected
    corrected_by INTEGER NULL,
    feedback_text TEXT NULL,
    submitted_at TEXT NULL,
    corrected_at TEXT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_session_homework_submission_no UNIQUE (institution_id, submit_no),
    CONSTRAINT uk_session_homework_submission_once UNIQUE (homework_id, student_id),
    CONSTRAINT fk_session_homework_submission_institution FOREIGN KEY (institution_id) REFERENCES org_institution (id),
    CONSTRAINT fk_session_homework_submission_homework FOREIGN KEY (homework_id) REFERENCES session_homework (id),
    CONSTRAINT fk_session_homework_submission_user FOREIGN KEY (user_id) REFERENCES sys_user (id),
    CONSTRAINT fk_session_homework_submission_student FOREIGN KEY (student_id) REFERENCES student_profile (id),
    CONSTRAINT fk_session_homework_submission_session FOREIGN KEY (session_id) REFERENCES series_cohort_session (id),
    CONSTRAINT fk_session_homework_submission_teacher FOREIGN KEY (corrected_by) REFERENCES staff_profile (id)
);

-- session_exam_submission：考试作答表
CREATE TABLE `session_exam_submission` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    institution_id INTEGER NOT NULL,
    exam_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    student_id INTEGER NOT NULL,
    attempt_no TEXT NOT NULL,
    attempt_status TEXT NOT NULL,  -- 枚举：not_started,in_progress,submitted,absent,timeout
    duration_seconds INTEGER NULL,
    score_value NUMERIC NULL,
    start_at TEXT NULL,
    submit_at TEXT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_session_exam_submission_no UNIQUE (institution_id, attempt_no),
    CONSTRAINT uk_session_exam_submission_once UNIQUE (exam_id, student_id),
    CONSTRAINT fk_session_exam_submission_institution FOREIGN KEY (institution_id) REFERENCES org_institution (id),
    CONSTRAINT fk_session_exam_submission_exam FOREIGN KEY (exam_id) REFERENCES session_exam (id),
    CONSTRAINT fk_session_exam_submission_user FOREIGN KEY (user_id) REFERENCES sys_user (id),
    CONSTRAINT fk_session_exam_submission_student FOREIGN KEY (student_id) REFERENCES student_profile (id)
);

-- ============================================================================
-- 域 9 · 互动（3）
-- ============================================================================

-- cohort_discussion_topic：班次讨论主题表
CREATE TABLE `cohort_discussion_topic` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    institution_id INTEGER NOT NULL,
    cohort_id INTEGER NOT NULL,
    creator_user_id INTEGER NOT NULL,
    topic_title TEXT NOT NULL,
    content_text TEXT NOT NULL,
    is_pinned INTEGER NOT NULL DEFAULT 0,  -- 枚举：0,1
    is_closed INTEGER NOT NULL DEFAULT 0,  -- 枚举：0,1
    view_count INTEGER NOT NULL DEFAULT 0,
    reply_count INTEGER NOT NULL DEFAULT 0,
    last_reply_at TEXT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT fk_cohort_discussion_topic_institution FOREIGN KEY (institution_id) REFERENCES org_institution (id),
    CONSTRAINT fk_cohort_discussion_topic_cohort FOREIGN KEY (cohort_id) REFERENCES series_cohort (id),
    CONSTRAINT fk_cohort_discussion_topic_creator FOREIGN KEY (creator_user_id) REFERENCES sys_user (id)
);

-- cohort_discussion_post：班次讨论回复表
CREATE TABLE `cohort_discussion_post` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    institution_id INTEGER NOT NULL,
    topic_id INTEGER NOT NULL,
    parent_post_id INTEGER NULL,
    author_user_id INTEGER NOT NULL,
    content_text TEXT NOT NULL,
    like_count INTEGER NOT NULL DEFAULT 0,
    reply_count INTEGER NOT NULL DEFAULT 0,
    yn INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT fk_cohort_discussion_post_institution FOREIGN KEY (institution_id) REFERENCES org_institution (id),
    CONSTRAINT fk_cohort_discussion_post_topic FOREIGN KEY (topic_id) REFERENCES cohort_discussion_topic (id),
    CONSTRAINT fk_cohort_discussion_post_parent FOREIGN KEY (parent_post_id) REFERENCES cohort_discussion_post (id),
    CONSTRAINT fk_cohort_discussion_post_author FOREIGN KEY (author_user_id) REFERENCES sys_user (id)
);

-- cohort_review：班次评价表
CREATE TABLE `cohort_review` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    institution_id INTEGER NOT NULL,
    cohort_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    student_id INTEGER NOT NULL,
    review_no TEXT NOT NULL,
    score_overall INTEGER NOT NULL,
    score_teacher INTEGER NOT NULL,
    score_content INTEGER NOT NULL,
    score_service INTEGER NOT NULL,
    review_tags TEXT NULL CHECK (review_tags IS NULL OR json_valid(review_tags)),
    review_content TEXT NULL,
    anonymous_flag INTEGER NOT NULL DEFAULT 0,  -- 枚举：0,1
    yn INTEGER NOT NULL DEFAULT 1,
    reviewed_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_cohort_review_no UNIQUE (institution_id, review_no),
    CONSTRAINT uk_cohort_review_once UNIQUE (cohort_id, student_id),
    CONSTRAINT fk_cohort_review_institution FOREIGN KEY (institution_id) REFERENCES org_institution (id),
    CONSTRAINT fk_cohort_review_cohort FOREIGN KEY (cohort_id) REFERENCES series_cohort (id),
    CONSTRAINT fk_cohort_review_user FOREIGN KEY (user_id) REFERENCES sys_user (id),
    CONSTRAINT fk_cohort_review_student FOREIGN KEY (student_id) REFERENCES student_profile (id)
);

-- ============================================================================
-- 域 10 · 服务（3）
-- ============================================================================

-- service_ticket：客服工单表
CREATE TABLE `service_ticket` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    institution_id INTEGER NOT NULL,
    ticket_no TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    student_id INTEGER NOT NULL,
    order_item_id INTEGER NOT NULL,
    refund_request_id INTEGER NULL,
    ticket_type TEXT NOT NULL,  -- 枚举：after_sales,complaint,refund
    ticket_source TEXT NOT NULL,  -- 枚举：user_app,customer_service,system_auto,admin_manual
    priority_level TEXT NOT NULL,  -- 枚举：low,medium,high,urgent
    ticket_status TEXT NOT NULL,  -- 枚举：pending,in_progress,closed
    assignee_user_id INTEGER NULL,
    title TEXT NOT NULL,
    ticket_content TEXT NOT NULL,
    yn INTEGER NOT NULL DEFAULT 1,
    first_response_at TEXT NULL,
    closed_at TEXT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_service_ticket_no UNIQUE (institution_id, ticket_no),
    CONSTRAINT fk_service_ticket_institution FOREIGN KEY (institution_id) REFERENCES org_institution (id),
    CONSTRAINT fk_service_ticket_user FOREIGN KEY (user_id) REFERENCES sys_user (id),
    CONSTRAINT fk_service_ticket_student FOREIGN KEY (student_id) REFERENCES student_profile (id),
    CONSTRAINT fk_service_ticket_order_item FOREIGN KEY (order_item_id) REFERENCES order_item (id),
    CONSTRAINT fk_service_ticket_refund_request FOREIGN KEY (refund_request_id) REFERENCES refund_request (id),
    CONSTRAINT fk_service_ticket_assignee FOREIGN KEY (assignee_user_id) REFERENCES sys_user (id)
);

-- service_ticket_follow_record：工单跟进记录表
CREATE TABLE `service_ticket_follow_record` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticket_id INTEGER NOT NULL,
    follow_user_id INTEGER NOT NULL,
    follow_type TEXT NOT NULL,  -- 枚举：reply_user,status_update,refund_review,internal_note,escalation
    follow_channel TEXT NOT NULL,  -- 枚举：phone,user_app,sms,wechat,internal_system,offline
    follow_result TEXT NOT NULL,  -- 枚举：pending_follow_up,user_confirmed,user_unreachable,resolved,escalated
    follow_content TEXT NOT NULL,
    followed_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT fk_service_ticket_follow_record_ticket FOREIGN KEY (ticket_id) REFERENCES service_ticket (id),
    CONSTRAINT fk_service_ticket_follow_record_user FOREIGN KEY (follow_user_id) REFERENCES sys_user (id)
);

-- service_ticket_satisfaction_survey：工单满意度调查表
CREATE TABLE `service_ticket_satisfaction_survey` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    survey_no TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    student_id INTEGER NOT NULL,
    ticket_id INTEGER NOT NULL,
    score_value INTEGER NULL,
    comment_text TEXT NULL,
    yn INTEGER NOT NULL DEFAULT 1,
    surveyed_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_service_ticket_satisfaction_survey_no UNIQUE (survey_no),
    CONSTRAINT uk_service_ticket_satisfaction_survey_ticket UNIQUE (ticket_id),
    CONSTRAINT fk_service_ticket_satisfaction_survey_user FOREIGN KEY (user_id) REFERENCES sys_user (id),
    CONSTRAINT fk_service_ticket_satisfaction_survey_student FOREIGN KEY (student_id) REFERENCES student_profile (id),
    CONSTRAINT fk_service_ticket_satisfaction_survey_ticket FOREIGN KEY (ticket_id) REFERENCES service_ticket (id)
);

-- ============================================================================
-- 域 11 · 经营衍生与风控（7）
-- ============================================================================

-- teacher_compensation_bill：教师课酬账单表
CREATE TABLE `teacher_compensation_bill` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    institution_id INTEGER NOT NULL,
    bill_no TEXT NOT NULL,
    teacher_id INTEGER NOT NULL,
    settle_period TEXT NOT NULL,
    bill_status TEXT NOT NULL,  -- 枚举：pending,approved,paid
    lesson_count INTEGER NOT NULL,
    base_amount NUMERIC NOT NULL DEFAULT 0,
    bonus_amount NUMERIC NOT NULL DEFAULT 0,
    deduction_amount NUMERIC NOT NULL DEFAULT 0,
    payable_amount NUMERIC NOT NULL,
    approver_user_id INTEGER NULL,
    yn INTEGER NOT NULL DEFAULT 1,
    settled_at TEXT NULL,
    paid_at TEXT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_teacher_compensation_bill_no UNIQUE (institution_id, bill_no),
    CONSTRAINT fk_teacher_compensation_bill_institution FOREIGN KEY (institution_id) REFERENCES org_institution (id),
    CONSTRAINT fk_teacher_compensation_bill_teacher FOREIGN KEY (teacher_id) REFERENCES staff_profile (id),
    CONSTRAINT fk_teacher_compensation_bill_approver FOREIGN KEY (approver_user_id) REFERENCES sys_user (id)
);

-- teacher_compensation_item：教师课酬明细表
CREATE TABLE `teacher_compensation_item` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    institution_id INTEGER NOT NULL,
    bill_id INTEGER NOT NULL,
    teacher_id INTEGER NOT NULL,
    cohort_id INTEGER NULL,
    session_id INTEGER NULL,
    item_type TEXT NOT NULL,  -- 枚举：session_fee,bonus,deduction,adjustment
    unit_price NUMERIC NULL,
    item_amount NUMERIC NOT NULL,
    remark TEXT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_teacher_compensation_item_session_fee UNIQUE (bill_id, session_id),
    CONSTRAINT fk_teacher_compensation_item_institution FOREIGN KEY (institution_id) REFERENCES org_institution (id),
    CONSTRAINT fk_teacher_compensation_item_bill FOREIGN KEY (bill_id) REFERENCES teacher_compensation_bill (id),
    CONSTRAINT fk_teacher_compensation_item_teacher FOREIGN KEY (teacher_id) REFERENCES staff_profile (id),
    CONSTRAINT fk_teacher_compensation_item_cohort FOREIGN KEY (cohort_id) REFERENCES series_cohort (id),
    CONSTRAINT fk_teacher_compensation_item_session FOREIGN KEY (session_id) REFERENCES series_cohort_session (id)
);

-- channel_commission_bill：渠道返佣账单表
CREATE TABLE `channel_commission_bill` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    institution_id INTEGER NOT NULL,
    bill_no TEXT NOT NULL,
    channel_id INTEGER NOT NULL,
    settle_period TEXT NOT NULL,
    bill_status TEXT NOT NULL,  -- 枚举：pending,approved,paid
    order_count INTEGER NOT NULL,
    commission_amount NUMERIC NOT NULL,
    approver_user_id INTEGER NULL,
    yn INTEGER NOT NULL DEFAULT 1,
    settled_at TEXT NULL,
    paid_at TEXT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_channel_commission_bill_no UNIQUE (institution_id, bill_no),
    CONSTRAINT fk_channel_commission_bill_institution FOREIGN KEY (institution_id) REFERENCES org_institution (id),
    CONSTRAINT fk_channel_commission_bill_channel FOREIGN KEY (channel_id) REFERENCES dim_channel (id),
    CONSTRAINT fk_channel_commission_bill_approver FOREIGN KEY (approver_user_id) REFERENCES sys_user (id)
);

-- channel_commission_item：渠道返佣明细表
CREATE TABLE `channel_commission_item` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    institution_id INTEGER NOT NULL,
    bill_id INTEGER NOT NULL,
    order_item_id INTEGER NOT NULL,
    commission_rate NUMERIC NOT NULL,
    base_amount NUMERIC NOT NULL,
    commission_amount NUMERIC NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_channel_commission_item_order_item UNIQUE (bill_id, order_item_id),
    CONSTRAINT fk_channel_commission_item_institution FOREIGN KEY (institution_id) REFERENCES org_institution (id),
    CONSTRAINT fk_channel_commission_item_bill FOREIGN KEY (bill_id) REFERENCES channel_commission_bill (id),
    CONSTRAINT fk_channel_commission_item_order_item FOREIGN KEY (order_item_id) REFERENCES order_item (id)
);

-- risk_alert_event：风险预警事件表
CREATE TABLE `risk_alert_event` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    institution_id INTEGER NOT NULL,
    alert_no TEXT NOT NULL,
    alert_type TEXT NOT NULL,  -- 枚举：refund_anomaly,learning_anomaly,exam_anomaly,ugc_anomaly,operation_anomaly
    risk_level TEXT NOT NULL,  -- 枚举：low,medium,high,critical
    related_user_id INTEGER NULL,
    related_student_id INTEGER NULL,
    cohort_id INTEGER NULL,
    session_id INTEGER NULL,
    order_item_id INTEGER NULL,
    refund_request_id INTEGER NULL,
    related_exam_attempt_id INTEGER NULL,
    ugc_content_type TEXT NULL,  -- 枚举：topic,post,review
    ugc_content_id INTEGER NULL,
    alert_source TEXT NOT NULL,  -- 枚举：rule_engine,manual_report,model_detection,scheduled_job
    alert_reason TEXT NOT NULL,
    event_payload TEXT NULL CHECK (event_payload IS NULL OR json_valid(event_payload)),
    alert_status TEXT NOT NULL,  -- 枚举：pending,in_progress,closed
    yn INTEGER NOT NULL DEFAULT 1,
    detected_at TEXT NOT NULL,
    closed_at TEXT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_risk_alert_event_no UNIQUE (institution_id, alert_no),
    CONSTRAINT fk_risk_alert_event_institution FOREIGN KEY (institution_id) REFERENCES org_institution (id),
    CONSTRAINT fk_risk_alert_event_user FOREIGN KEY (related_user_id) REFERENCES sys_user (id),
    CONSTRAINT fk_risk_alert_event_student FOREIGN KEY (related_student_id) REFERENCES student_profile (id),
    CONSTRAINT fk_risk_alert_event_cohort FOREIGN KEY (cohort_id) REFERENCES series_cohort (id),
    CONSTRAINT fk_risk_alert_event_session FOREIGN KEY (session_id) REFERENCES series_cohort_session (id),
    CONSTRAINT fk_risk_alert_event_order_item FOREIGN KEY (order_item_id) REFERENCES order_item (id),
    CONSTRAINT fk_risk_alert_event_refund_request FOREIGN KEY (refund_request_id) REFERENCES refund_request (id),
    CONSTRAINT fk_risk_alert_event_exam_attempt FOREIGN KEY (related_exam_attempt_id) REFERENCES session_exam_submission (id)
);

-- risk_disposal_record：风险处置记录表
CREATE TABLE `risk_disposal_record` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    alert_id INTEGER NOT NULL,
    handler_user_id INTEGER NOT NULL,
    action_type TEXT NOT NULL,  -- 枚举：review,contact_user,freeze_account,mark_false_positive,close_alert
    action_result TEXT NOT NULL,  -- 枚举：pending_follow_up,confirmed_risk,false_positive,resolved
    action_note TEXT NULL,
    handled_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT fk_risk_disposal_record_alert FOREIGN KEY (alert_id) REFERENCES risk_alert_event (id),
    CONSTRAINT fk_risk_disposal_record_handler FOREIGN KEY (handler_user_id) REFERENCES sys_user (id)
);

-- ugc_moderation_task：内容审核任务表
CREATE TABLE `ugc_moderation_task` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    institution_id INTEGER NOT NULL,
    task_no TEXT NOT NULL,
    content_type TEXT NOT NULL,  -- 枚举：topic,post,review
    topic_id INTEGER NULL,
    post_id INTEGER NULL,
    review_id INTEGER NULL,
    submit_user_id INTEGER NOT NULL,
    moderator_user_id INTEGER NULL,
    moderation_status TEXT NOT NULL,  -- 枚举：pending,approved,rejected
    risk_level TEXT NOT NULL,  -- 枚举：low,medium,high
    reject_reason TEXT NULL,
    yn INTEGER NOT NULL DEFAULT 1,
    submitted_at TEXT NOT NULL,
    moderated_at TEXT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_ugc_moderation_task_no UNIQUE (institution_id, task_no),
    CONSTRAINT fk_ugc_moderation_task_institution FOREIGN KEY (institution_id) REFERENCES org_institution (id),
    CONSTRAINT fk_ugc_moderation_task_topic FOREIGN KEY (topic_id) REFERENCES cohort_discussion_topic (id),
    CONSTRAINT fk_ugc_moderation_task_post FOREIGN KEY (post_id) REFERENCES cohort_discussion_post (id),
    CONSTRAINT fk_ugc_moderation_task_review FOREIGN KEY (review_id) REFERENCES cohort_review (id),
    CONSTRAINT fk_ugc_moderation_task_submit_user FOREIGN KEY (submit_user_id) REFERENCES sys_user (id),
    CONSTRAINT fk_ugc_moderation_task_moderator FOREIGN KEY (moderator_user_id) REFERENCES sys_user (id)
);

-- ============================================================================
-- 域 12 · 权限治理（5 张表，PRD 7.2；66 -> 71）
-- 字段与约束依据：docs/design/plans/权限数据模型-plan.md 表 1~表 5
-- ============================================================================

-- 表 67/71 角色定义（FR-IAM-02：角色必须声明数据范围）
CREATE TABLE `sys_role` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    role_code TEXT NOT NULL,               -- 角色编码，如 student / platform_admin
    role_name TEXT NOT NULL,               -- 中文名
    scope_type TEXT NOT NULL,              -- 枚举：self,campus,institution,all（默认数据范围）
    max_scope_type TEXT NOT NULL,          -- 枚举：self,campus,institution,all（可被授予的最宽范围，D4）
    is_builtin INTEGER NOT NULL DEFAULT 0, -- 1 = 8 个预置角色，不可物理删除
    sort_no INTEGER NOT NULL DEFAULT 0,
    remark TEXT NULL,
    yn INTEGER NOT NULL DEFAULT 1,         -- 停用即置 0（FR-IAM-02）
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_sys_role_code UNIQUE (role_code)
);

-- 表 68/71 权限点注册表（FR-IAM-01）
CREATE TABLE `sys_permission` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    permission_no TEXT NOT NULL,           -- P001~P054，发布后不复用、不重排
    permission_code TEXT NOT NULL,         -- 域:资源:动作
    permission_name TEXT NOT NULL,
    domain TEXT NOT NULL,                  -- course/marketing/trade/learning/interaction/service/user/system
    resource TEXT NOT NULL,
    action TEXT NOT NULL,
    flag_anonymous INTEGER NOT NULL DEFAULT 0, -- 匿名可访问（不查角色）
    flag_self INTEGER NOT NULL DEFAULT 0,      -- 强制追加 user_id = 当前用户
    flag_scope INTEGER NOT NULL DEFAULT 0,     -- 需按数据范围判定资源归属
    flag_admin INTEGER NOT NULL DEFAULT 0,     -- 管理域端点
    is_builtin INTEGER NOT NULL DEFAULT 1,
    sort_no INTEGER NOT NULL DEFAULT 0,
    yn INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_sys_permission_no UNIQUE (permission_no),
    CONSTRAINT uk_sys_permission_code UNIQUE (permission_code)
);

-- 表 69/71 角色-权限绑定（唯一键即幂等，FR-IAM-03 / FR-IAM-05）
CREATE TABLE `sys_role_permission` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    role_id INTEGER NOT NULL,
    permission_id INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    CONSTRAINT uk_sys_role_permission UNIQUE (role_id, permission_id),
    CONSTRAINT fk_sys_role_permission_role FOREIGN KEY (role_id) REFERENCES `sys_role` (id),
    CONSTRAINT fk_sys_role_permission_permission FOREIGN KEY (permission_id) REFERENCES `sys_permission` (id)
);

-- 表 70/71 用户角色授予（撤销写时间戳不删行，D2 / D3）
CREATE TABLE `sys_user_role` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    role_id INTEGER NOT NULL,
    scope_type TEXT NOT NULL,              -- 枚举：self,campus,institution,all（本次授予的实际范围）
    scope_id INTEGER NOT NULL DEFAULT 0,   -- 机构/校区 ID；0 表示无组织节点（D3）
    granted_by INTEGER NULL,               -- 系统回填时为 NULL
    granted_at TEXT NOT NULL,
    revoked_at TEXT NOT NULL DEFAULT '9999-12-31 23:59:59', -- 哨兵值表示未撤销（D2）
    revoke_reason TEXT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT uk_sys_user_role UNIQUE (user_id, role_id, scope_id, revoked_at),
    CONSTRAINT fk_sys_user_role_user FOREIGN KEY (user_id) REFERENCES `sys_user` (id),
    CONSTRAINT fk_sys_user_role_role FOREIGN KEY (role_id) REFERENCES `sys_role` (id),
    CONSTRAINT fk_sys_user_role_granted_by FOREIGN KEY (granted_by) REFERENCES `sys_user` (id)
);

-- 表 71/71 鉴权审计（只追加，无 yn；PRD 7.1 / 7.2）
CREATE TABLE `sys_auth_audit_log` (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NULL,                  -- 匿名拒绝时为 NULL
    institution_id INTEGER NULL,           -- 机构上下文（PRD 5.10）
    request_id TEXT NULL,                  -- X-Request-Id，与日志串联
    http_method TEXT NOT NULL,
    path_template TEXT NOT NULL,           -- 模板化路径，如 /api/v1/users/:id
    required_permission TEXT NULL,         -- 所需权限点的**编码**（鉴权执行引擎-plan Task 5）
    result TEXT NOT NULL,                  -- 枚举：allow,deny
    deny_type TEXT NULL,                   -- 枚举：no_role,missing_permission,scope_denied,invalid_context
    detail TEXT NULL,
    client_ip TEXT NULL,
    created_at TEXT NOT NULL
);

-- ============================================================================
-- 索引：仅补「数据范围判定与新端点真正会扫的过滤列」（PRD 7.7 其余延迟到百万级）
-- ============================================================================
-- PRD 5.8 第 5 步：按用户加载生效授予
CREATE INDEX idx_sys_user_role_user_revoked ON sys_user_role (user_id, revoked_at);
-- 角色详情统计持有者、LAST_ADMIN_PROTECTED 校验
CREATE INDEX idx_sys_user_role_role_revoked ON sys_user_role (role_id, revoked_at);
-- 审计按用户筛选（管理接口 #15）
CREATE INDEX idx_sys_auth_audit_user_time ON sys_auth_audit_log (user_id, created_at);
-- 审计按端点聚合
CREATE INDEX idx_sys_auth_audit_path_time ON sys_auth_audit_log (path_template, created_at);
-- 审计按结果筛选（deny 排障主路径）
CREATE INDEX idx_sys_auth_audit_result_time ON sys_auth_audit_log (result, created_at);
-- GET /me/orders 按用户倒序分页
CREATE INDEX idx_order_user_created ON `order` (user_id, created_at);
-- 订单详情装配明细（每单 1~3 行）
CREATE INDEX idx_order_item_order ON order_item (order_id);
-- 支付摘要与回调幂等校验
CREATE INDEX idx_payment_record_order ON payment_record (order_id);
-- 退款队列（客服作业-plan）
CREATE INDEX idx_refund_request_status_time ON refund_request (refund_status, created_at);
-- 工单队列排序（客服作业-plan）
CREATE INDEX idx_service_ticket_status_priority ON service_ticket (ticket_status, priority_level);
-- 学习中心入口：我的班次
CREATE INDEX idx_student_cohort_rel_user_status ON student_cohort_rel (user_id, enroll_status);
-- 系列详情展开班次
CREATE INDEX idx_series_cohort_series ON series_cohort (series_id);
CREATE INDEX idx_coupon_receive_record_user_coupon ON `coupon_receive_record` (user_id, coupon_id);

COMMIT;

PRAGMA foreign_keys = ON;    -- 脚本执行完毕后本连接即启用外键；应用每次连接也须开启
