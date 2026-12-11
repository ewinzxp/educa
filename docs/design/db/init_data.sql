-- ============================================================================
-- edu-data · 初始化数据脚本（MVP · SQLite 3）
-- ============================================================================
-- 前置：先执行 script.sql
-- 执行：sqlite3 app.db < init_data.sql
--
-- 可重复执行：全部 INSERT 使用 ON CONFLICT DO NOTHING。
--   刻意不用 INSERT OR IGNORE——后者连外键冲突也一起吞掉，会把数据错误藏起来；
--   ON CONFLICT DO NOTHING 只忽略唯一键冲突，外键写错仍会当场报错。
--
-- 分五段，可按需取舍：
--   第 1 段 基础字典（7 张 dim_*，MVP 最小可用集，生产由 seeds CSV / 生成器接管）
--   第 2 段 组织（2 机构 / 3 校区 / 6 部门 / 7 职员角色 / 3 教室 / 负责人）
--   第 3 段 账号与档案（10 个演示账号 + 7 职员档案 + 2 学员档案）
--   第 4 段 权限注册表（54 权限点 / 8 角色 / 318 绑定）+ 角色授予——已废止
--   第 5 段 演示用业务闭环与审计样例（**可整段删除**，仅用于把界面点亮）
--
-- ⚠️ 归档说明（2026-12-10）：第 4 段权限数据与第 5 段审计样例属于已删除的 RBAC
--    体系，执行时可整段跳过；本文仅作历史归档，不作为现行初始化依据。
--
-- 时间口径：全部为 Asia/Shanghai 的 'YYYY-MM-DD HH:MM:SS'，固定字面量而非 now()，
--   保证重复执行结果一致、便于比对。
-- ============================================================================

PRAGMA foreign_keys = ON;
BEGIN;

-- ============================================================================
-- 第 1 段 · 基础字典（7 张 dim_*）
-- ============================================================================

-- 招生渠道（8 条，两级分类；PRD 7.4 生产集为 20 条）
INSERT INTO `dim_channel` (id, channel_category_code, channel_category_name, channel_code, channel_name, sort_no, yn, created_at, updated_at) VALUES (1, 'online', '线上', 'online_search', '自然搜索', 1, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_channel` (id, channel_category_code, channel_category_name, channel_code, channel_name, sort_no, yn, created_at, updated_at) VALUES (2, 'online', '线上', 'social_media', '社交媒体', 2, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_channel` (id, channel_category_code, channel_category_name, channel_code, channel_name, sort_no, yn, created_at, updated_at) VALUES (3, 'online', '线上', 'paid_ads', '信息流广告', 3, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_channel` (id, channel_category_code, channel_category_name, channel_code, channel_name, sort_no, yn, created_at, updated_at) VALUES (4, 'offline', '线下', 'campus_walkin', '到店咨询', 4, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_channel` (id, channel_category_code, channel_category_name, channel_code, channel_name, sort_no, yn, created_at, updated_at) VALUES (5, 'offline', '线下', 'ground_promo', '地推活动', 5, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_channel` (id, channel_category_code, channel_category_name, channel_code, channel_name, sort_no, yn, created_at, updated_at) VALUES (6, 'referral', '转介绍', 'referral', '老带新', 6, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_channel` (id, channel_category_code, channel_category_name, channel_code, channel_name, sort_no, yn, created_at, updated_at) VALUES (7, 'partner', '合作', 'partner', '渠道合作', 7, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_channel` (id, channel_category_code, channel_category_name, channel_code, channel_name, sort_no, yn, created_at, updated_at) VALUES (8, 'other', '其他', 'other', '其他来源', 8, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;

-- 课程分类树（12 条，两级；parent_id 自关联，必须先插父后插子）
INSERT INTO `dim_course_category` (id, parent_id, category_code, category_name, category_level, sort_no, yn, created_at, updated_at) VALUES (1, NULL, 'k12', '中小学', 1, 1, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_course_category` (id, parent_id, category_code, category_name, category_level, sort_no, yn, created_at, updated_at) VALUES (2, NULL, 'it', '职业技能', 1, 2, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_course_category` (id, parent_id, category_code, category_name, category_level, sort_no, yn, created_at, updated_at) VALUES (3, NULL, 'design', '设计创意', 1, 3, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_course_category` (id, parent_id, category_code, category_name, category_level, sort_no, yn, created_at, updated_at) VALUES (4, NULL, 'finance', '财会金融', 1, 4, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_course_category` (id, parent_id, category_code, category_name, category_level, sort_no, yn, created_at, updated_at) VALUES (5, 1, 'k12_math', '数学', 2, 11, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_course_category` (id, parent_id, category_code, category_name, category_level, sort_no, yn, created_at, updated_at) VALUES (6, 1, 'k12_english', '英语', 2, 12, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_course_category` (id, parent_id, category_code, category_name, category_level, sort_no, yn, created_at, updated_at) VALUES (7, 1, 'k12_physics', '物理', 2, 13, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_course_category` (id, parent_id, category_code, category_name, category_level, sort_no, yn, created_at, updated_at) VALUES (8, 2, 'it_java', 'Java 开发', 2, 21, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_course_category` (id, parent_id, category_code, category_name, category_level, sort_no, yn, created_at, updated_at) VALUES (9, 2, 'it_data', '数据分析', 2, 22, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_course_category` (id, parent_id, category_code, category_name, category_level, sort_no, yn, created_at, updated_at) VALUES (10, 2, 'it_test', '软件测试', 2, 23, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_course_category` (id, parent_id, category_code, category_name, category_level, sort_no, yn, created_at, updated_at) VALUES (11, 3, 'design_ui', 'UI 设计', 2, 31, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_course_category` (id, parent_id, category_code, category_name, category_level, sort_no, yn, created_at, updated_at) VALUES (12, 4, 'finance_cpa', 'CPA 考证', 2, 41, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;

-- 题型（5 条）
INSERT INTO `dim_question_type` (id, type_code, type_name, objective_flag, auto_marking_flag, sort_no, yn, created_at, updated_at) VALUES (1, 'single_choice', '单选题', 1, 1, 1, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_question_type` (id, type_code, type_name, objective_flag, auto_marking_flag, sort_no, yn, created_at, updated_at) VALUES (2, 'multiple_choice', '多选题', 1, 1, 2, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_question_type` (id, type_code, type_name, objective_flag, auto_marking_flag, sort_no, yn, created_at, updated_at) VALUES (3, 'true_false', '判断题', 1, 1, 3, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_question_type` (id, type_code, type_name, objective_flag, auto_marking_flag, sort_no, yn, created_at, updated_at) VALUES (4, 'fill_blank', '填空题', 0, 1, 4, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_question_type` (id, type_code, type_name, objective_flag, auto_marking_flag, sort_no, yn, created_at, updated_at) VALUES (5, 'short_answer', '简答题', 0, 0, 5, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;

-- 学习者身份（4 条）
INSERT INTO `dim_learner_identity` (id, identity_code, identity_name, sort_no, yn, created_at, updated_at) VALUES (1, 'student', '在校学生', 1, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_learner_identity` (id, identity_code, identity_name, sort_no, yn, created_at, updated_at) VALUES (2, 'parent', '家长', 2, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_learner_identity` (id, identity_code, identity_name, sort_no, yn, created_at, updated_at) VALUES (3, 'worker', '在职人员', 3, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_learner_identity` (id, identity_code, identity_name, sort_no, yn, created_at, updated_at) VALUES (4, 'other', '其他', 4, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;

-- 学业层级（3 学段 + 5 年级；PRD 7.4 生产集为 26 条）
INSERT INTO `dim_grade` (id, parent_id, grade_code, grade_name, grade_type, sort_no, yn, created_at, updated_at) VALUES (1, NULL, 'stage_primary', '小学', 'stage', 1, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_grade` (id, parent_id, grade_code, grade_name, grade_type, sort_no, yn, created_at, updated_at) VALUES (2, NULL, 'stage_junior', '初中', 'stage', 2, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_grade` (id, parent_id, grade_code, grade_name, grade_type, sort_no, yn, created_at, updated_at) VALUES (3, NULL, 'stage_senior', '高中', 'stage', 3, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_grade` (id, parent_id, grade_code, grade_name, grade_type, sort_no, yn, created_at, updated_at) VALUES (4, 1, 'grade_4', '四年级', 'grade', 11, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_grade` (id, parent_id, grade_code, grade_name, grade_type, sort_no, yn, created_at, updated_at) VALUES (5, 1, 'grade_6', '六年级', 'grade', 13, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_grade` (id, parent_id, grade_code, grade_name, grade_type, sort_no, yn, created_at, updated_at) VALUES (6, 2, 'grade_7', '初一', 'grade', 21, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_grade` (id, parent_id, grade_code, grade_name, grade_type, sort_no, yn, created_at, updated_at) VALUES (7, 2, 'grade_9', '初三', 'grade', 23, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_grade` (id, parent_id, grade_code, grade_name, grade_type, sort_no, yn, created_at, updated_at) VALUES (8, 3, 'grade_10', '高一', 'grade', 31, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;

-- 学历层次（5 条）
INSERT INTO `dim_education_level` (id, level_code, level_name, sort_no, yn, created_at, updated_at) VALUES (1, 'high_school', '高中', 1, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_education_level` (id, level_code, level_name, sort_no, yn, created_at, updated_at) VALUES (2, 'college', '大专', 2, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_education_level` (id, level_code, level_name, sort_no, yn, created_at, updated_at) VALUES (3, 'bachelor', '本科', 3, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_education_level` (id, level_code, level_name, sort_no, yn, created_at, updated_at) VALUES (4, 'master', '硕士', 4, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_education_level` (id, level_code, level_name, sort_no, yn, created_at, updated_at) VALUES (5, 'doctor', '博士', 5, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;

-- 学习目标（5 条）
INSERT INTO `dim_learning_goal` (id, goal_code, goal_name, sort_no, yn, created_at, updated_at) VALUES (1, 'exam', '应试提分', 1, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_learning_goal` (id, goal_code, goal_name, sort_no, yn, created_at, updated_at) VALUES (2, 'employment', '求职就业', 2, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_learning_goal` (id, goal_code, goal_name, sort_no, yn, created_at, updated_at) VALUES (3, 'promotion', '职业晋升', 3, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_learning_goal` (id, goal_code, goal_name, sort_no, yn, created_at, updated_at) VALUES (4, 'certificate', '考取证书', 4, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `dim_learning_goal` (id, goal_code, goal_name, sort_no, yn, created_at, updated_at) VALUES (5, 'interest', '兴趣拓展', 5, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;

-- ============================================================================
-- 第 2 段 · 组织（PRD 5.10 的机构上下文由 org_institution / org_campus 提供）
-- ============================================================================

-- 2 家机构（第二家用于演示跨机构 404 DATA_SCOPE_DENIED）
INSERT INTO `org_institution` (id, institution_code, institution_name, institution_type, province, city, district, address, yn, created_at, updated_at) VALUES (1, 'INS000001', '星辰教育', 'training_center', '北京市', '北京市', '朝阳区', '望京街 10 号', 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `org_institution` (id, institution_code, institution_name, institution_type, province, city, district, address, yn, created_at, updated_at) VALUES (2, 'INS000002', '辰光教育', 'education_brand', '北京市', '北京市', '海淀区', '中关村大街 5 号', 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;

-- 3 个校区（机构 1 两个、机构 2 一个）
INSERT INTO `org_campus` (id, institution_id, campus_code, campus_name, province, city, district, address, yn, created_at, updated_at) VALUES (1, 1, 'CP0001', '望京校区', '北京市', '北京市', '朝阳区', NULL, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `org_campus` (id, institution_id, campus_code, campus_name, province, city, district, address, yn, created_at, updated_at) VALUES (2, 1, 'CP0002', '中关村校区', '北京市', '北京市', '海淀区', NULL, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `org_campus` (id, institution_id, campus_code, campus_name, province, city, district, address, yn, created_at, updated_at) VALUES (3, 2, 'CP0003', '海淀校区', '北京市', '北京市', '海淀区', NULL, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;

-- 6 个部门（运营部不挂校区，用于演示 campus 档范围）
INSERT INTO `org_department` (id, institution_id, campus_id, parent_id, dept_code, dept_name, sort_no, yn, created_at, updated_at) VALUES (1, 1, 1, NULL, 'DEPT001', '教学部', 1, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `org_department` (id, institution_id, campus_id, parent_id, dept_code, dept_name, sort_no, yn, created_at, updated_at) VALUES (2, 1, 1, NULL, 'DEPT002', '课程顾问部', 2, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `org_department` (id, institution_id, campus_id, parent_id, dept_code, dept_name, sort_no, yn, created_at, updated_at) VALUES (3, 1, 1, NULL, 'DEPT003', '教务部', 3, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `org_department` (id, institution_id, campus_id, parent_id, dept_code, dept_name, sort_no, yn, created_at, updated_at) VALUES (4, 1, 1, NULL, 'DEPT004', '客服部', 4, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `org_department` (id, institution_id, campus_id, parent_id, dept_code, dept_name, sort_no, yn, created_at, updated_at) VALUES (5, 1, NULL, NULL, 'DEPT005', '运营部', 5, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `org_department` (id, institution_id, campus_id, parent_id, dept_code, dept_name, sort_no, yn, created_at, updated_at) VALUES (6, 2, 3, NULL, 'DEPT006', '综合部', 6, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;

-- 7 条人事角色（role_category 六值；机构 2 只建管理角色）。role_category -> sys_role 的映射在应用常量里（权限数据模型-plan D1/D6），不在库里另建映射表
INSERT INTO `org_staff_role` (id, institution_id, role_code, role_name, role_category, sort_no, yn, created_at, updated_at) VALUES (1, 1, 'TEACHER', '讲师', 'teacher', 1, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `org_staff_role` (id, institution_id, role_code, role_name, role_category, sort_no, yn, created_at, updated_at) VALUES (2, 1, 'ACADEMIC', '教务', 'academic', 2, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `org_staff_role` (id, institution_id, role_code, role_name, role_category, sort_no, yn, created_at, updated_at) VALUES (3, 1, 'SALES', '课程顾问', 'sales', 3, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `org_staff_role` (id, institution_id, role_code, role_name, role_category, sort_no, yn, created_at, updated_at) VALUES (4, 1, 'OPERATIONS', '运营', 'operations', 4, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `org_staff_role` (id, institution_id, role_code, role_name, role_category, sort_no, yn, created_at, updated_at) VALUES (5, 1, 'SERVICE', '客服', 'service', 5, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `org_staff_role` (id, institution_id, role_code, role_name, role_category, sort_no, yn, created_at, updated_at) VALUES (6, 1, 'MANAGEMENT', '机构管理者', 'management', 6, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `org_staff_role` (id, institution_id, role_code, role_name, role_category, sort_no, yn, created_at, updated_at) VALUES (7, 2, 'MANAGEMENT', '机构管理者', 'management', 1, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;

-- 3 间教室
INSERT INTO `org_classroom` (id, institution_id, campus_id, room_code, room_name, room_type, max_capacity, yn, created_at, updated_at) VALUES (1, 1, 1, 'ROOM001', '望京 A101', 'physical', 60, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `org_classroom` (id, institution_id, campus_id, room_code, room_name, room_type, max_capacity, yn, created_at, updated_at) VALUES (2, 1, 1, 'ROOM002', '望京直播间', 'live', NULL, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `org_classroom` (id, institution_id, campus_id, room_code, room_name, room_type, max_capacity, yn, created_at, updated_at) VALUES (3, 2, 3, 'ROOM003', '海淀 B201', 'physical', 40, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;

-- ============================================================================
-- 第 3 段 · 账号与档案
-- ============================================================================

-- 10 个演示账号：70001 超管 / 70010 零角色（演示 NO_ROLE_ASSIGNED）
INSERT INTO `sys_user` (id, nickname, real_name, mobile, email, gender, avatar_url, birthday, yn, last_login_at, created_at, updated_at) VALUES (70001, '平台超管', '赵超管', '13800000001', 'admin@demo.local', 'male', NULL, NULL, 1, NULL, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_user` (id, nickname, real_name, mobile, email, gender, avatar_url, birthday, yn, last_login_at, created_at, updated_at) VALUES (70002, '星辰-机构管理者', '王管理', '13800000002', 'wang@demo.local', 'female', NULL, NULL, 1, NULL, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_user` (id, nickname, real_name, mobile, email, gender, avatar_url, birthday, yn, last_login_at, created_at, updated_at) VALUES (70003, '星辰-运营', '钱运营', '13800000003', 'qian@demo.local', 'male', NULL, NULL, 1, NULL, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_user` (id, nickname, real_name, mobile, email, gender, avatar_url, birthday, yn, last_login_at, created_at, updated_at) VALUES (70004, '星辰-客服', '孙客服', '13800000004', 'sun@demo.local', 'female', NULL, NULL, 1, NULL, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_user` (id, nickname, real_name, mobile, email, gender, avatar_url, birthday, yn, last_login_at, created_at, updated_at) VALUES (70005, '星辰-课程顾问', '李销售', '13800000005', 'li@demo.local', 'male', NULL, NULL, 1, NULL, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_user` (id, nickname, real_name, mobile, email, gender, avatar_url, birthday, yn, last_login_at, created_at, updated_at) VALUES (70006, '星辰-教务', '周教务', '13800000006', 'zhou@demo.local', 'female', NULL, NULL, 1, NULL, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_user` (id, nickname, real_name, mobile, email, gender, avatar_url, birthday, yn, last_login_at, created_at, updated_at) VALUES (70007, '星辰-讲师', '吴老师', '13800000007', 'wu@demo.local', 'male', NULL, NULL, 1, NULL, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_user` (id, nickname, real_name, mobile, email, gender, avatar_url, birthday, yn, last_login_at, created_at, updated_at) VALUES (70008, '学员-陈同学', '陈学员', '13800000008', 'chen@demo.local', 'female', NULL, NULL, 1, NULL, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_user` (id, nickname, real_name, mobile, email, gender, avatar_url, birthday, yn, last_login_at, created_at, updated_at) VALUES (70009, '辰光-学员', '林同学', '13800000009', 'lin@demo.local', 'male', NULL, NULL, 1, NULL, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_user` (id, nickname, real_name, mobile, email, gender, avatar_url, birthday, yn, last_login_at, created_at, updated_at) VALUES (70010, '新入职-待分配', '郑待分配', '13800000010', 'zheng@demo.local', 'female', NULL, NULL, 1, NULL, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;

-- 8 份职员档案（70002 跨两机构各一份；70003 不挂校区，用于对照 institution 档）
INSERT INTO `staff_profile` (id, user_id, institution_id, campus_id, dept_id, staff_no, staff_role_id, teacher_intro, yn, created_at, updated_at) VALUES (1, 70001, 1, 1, 5, 'STAFF001', 6, NULL, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `staff_profile` (id, user_id, institution_id, campus_id, dept_id, staff_no, staff_role_id, teacher_intro, yn, created_at, updated_at) VALUES (2, 70002, 1, 1, 5, 'STAFF002', 6, NULL, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `staff_profile` (id, user_id, institution_id, campus_id, dept_id, staff_no, staff_role_id, teacher_intro, yn, created_at, updated_at) VALUES (3, 70003, 1, NULL, 5, 'STAFF003', 4, NULL, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `staff_profile` (id, user_id, institution_id, campus_id, dept_id, staff_no, staff_role_id, teacher_intro, yn, created_at, updated_at) VALUES (4, 70004, 1, 1, 4, 'STAFF004', 5, NULL, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `staff_profile` (id, user_id, institution_id, campus_id, dept_id, staff_no, staff_role_id, teacher_intro, yn, created_at, updated_at) VALUES (5, 70005, 1, 1, 2, 'STAFF005', 3, NULL, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `staff_profile` (id, user_id, institution_id, campus_id, dept_id, staff_no, staff_role_id, teacher_intro, yn, created_at, updated_at) VALUES (6, 70006, 1, 1, 3, 'STAFF006', 2, NULL, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `staff_profile` (id, user_id, institution_id, campus_id, dept_id, staff_no, staff_role_id, teacher_intro, yn, created_at, updated_at) VALUES (7, 70007, 1, 1, 1, 'STAFF007', 1, '8 年数据分析与 Java 授课经验，擅长把项目拆成可练习的小任务。', 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `staff_profile` (id, user_id, institution_id, campus_id, dept_id, staff_no, staff_role_id, teacher_intro, yn, created_at, updated_at) VALUES (8, 70002, 2, 3, 6, 'STAFF008', 7, NULL, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;

-- 2 份学员档案（student_profile 无 institution 列，机构归属由数据范围链路推导）
INSERT INTO `student_profile` (id, user_id, learner_identity_id, learning_goal_id, education_level_id, grade_id, school_name, entrance_year, industry_name, job_role_name, career_stage, years_of_experience, profile_note, yn, created_at, updated_at) VALUES (1, 70008, 3, 2, 3, NULL, '北京信息科技大学', 2019, '互联网', '运营专员', '初级', 2, '想转数据分析岗', 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `student_profile` (id, user_id, learner_identity_id, learning_goal_id, education_level_id, grade_id, school_name, entrance_year, industry_name, job_role_name, career_stage, years_of_experience, profile_note, yn, created_at, updated_at) VALUES (2, 70009, 1, 1, 1, 8, '海淀实验中学', 2025, NULL, NULL, NULL, NULL, '高二在读，目标高考提分', 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;

-- 机构负责人（一机构一人；staff_id 指向 staff_profile.id）
INSERT INTO `org_institution_manager` (id, institution_id, staff_id, yn, created_at, updated_at) VALUES (1, 1, 2, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `org_institution_manager` (id, institution_id, staff_id, yn, created_at, updated_at) VALUES (2, 2, 8, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;

-- 校区负责人
INSERT INTO `org_campus_manager` (id, campus_id, staff_id, yn, created_at, updated_at) VALUES (1, 1, 4, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;

-- 部门负责人
INSERT INTO `org_department_manager` (id, department_id, staff_id, yn, created_at, updated_at) VALUES (1, 1, 7, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `org_department_manager` (id, department_id, staff_id, yn, created_at, updated_at) VALUES (2, 4, 4, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;

-- ============================================================================
-- 第 4 段 · 权限注册表（54 权限点 / 8 角色 / 318 绑定）
--   数据来源：app/web/src/constants/{permissions,roles}.ts（逐条对齐 PRD 附录 C/D，
--   已有 36 个单测钉住；本段由脚本生成，未手工转录）
--   编号规则：P001~P054 一旦发布不复用、不重排
-- ============================================================================

-- 54 个权限点（标记位 self/scope/admin/anonymous = 31/3/9/3，由编码后缀与编号区间推导，与业务代码同一规则）
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (1, 'P001', 'course:series:read', '课程系列读取', 'course', 'series', 'read', 1, 0, 0, 0, 1, 1, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (2, 'P002', 'course:cohort:read', '班次读取', 'course', 'cohort', 'read', 1, 0, 0, 0, 1, 2, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (3, 'P003', 'interaction:review:read', '班次评价读取', 'interaction', 'review', 'read', 1, 0, 0, 0, 1, 3, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (4, 'P004', 'user:profile:read_self', '个人资料', 'user', 'profile', 'read_self', 0, 1, 0, 0, 1, 4, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (5, 'P005', 'user:student_profile:read_self', '学员档案', 'user', 'student_profile', 'read_self', 0, 1, 0, 0, 1, 5, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (6, 'P006', 'user:learning_summary:read_self', '学习汇总', 'user', 'learning_summary', 'read_self', 0, 1, 0, 0, 1, 6, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (7, 'P007', 'marketing:favorite:read_self', '收藏列表', 'marketing', 'favorite', 'read_self', 0, 1, 0, 0, 1, 7, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (8, 'P008', 'marketing:favorite:write_self', '收藏增删', 'marketing', 'favorite', 'write_self', 0, 1, 0, 0, 1, 8, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (9, 'P009', 'marketing:consultation:create_self', '提交咨询', 'marketing', 'consultation', 'create_self', 0, 1, 0, 0, 1, 9, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (10, 'P010', 'marketing:consultation:read_self', '我的咨询', 'marketing', 'consultation', 'read_self', 0, 1, 0, 0, 1, 10, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (11, 'P011', 'marketing:coupon:read', '可领券列表', 'marketing', 'coupon', 'read', 0, 0, 0, 0, 1, 11, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (12, 'P012', 'marketing:coupon:receive_self', '领取优惠券', 'marketing', 'coupon', 'receive_self', 0, 1, 0, 0, 1, 12, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (13, 'P013', 'marketing:coupon:read_self', '我的优惠券', 'marketing', 'coupon', 'read_self', 0, 1, 0, 0, 1, 13, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (14, 'P014', 'trade:cart:read_self', '购物车查看', 'trade', 'cart', 'read_self', 0, 1, 0, 0, 1, 14, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (15, 'P015', 'trade:cart:write_self', '购物车增删', 'trade', 'cart', 'write_self', 0, 1, 0, 0, 1, 15, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (16, 'P016', 'trade:order:quote_self', '订单试算', 'trade', 'order', 'quote_self', 0, 1, 0, 0, 1, 16, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (17, 'P017', 'trade:order:create_self', '创建订单', 'trade', 'order', 'create_self', 0, 1, 0, 0, 1, 17, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (18, 'P018', 'trade:order:read_self', '订单查看', 'trade', 'order', 'read_self', 0, 1, 0, 0, 1, 18, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (19, 'P019', 'trade:order:cancel_self', '取消订单', 'trade', 'order', 'cancel_self', 0, 1, 0, 0, 1, 19, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (20, 'P020', 'trade:payment:create_self', '创建支付', 'trade', 'payment', 'create_self', 0, 1, 0, 0, 1, 20, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (21, 'P021', 'trade:payment:read_self', '支付查看', 'trade', 'payment', 'read_self', 0, 1, 0, 0, 1, 21, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (22, 'P022', 'trade:payment:close_self', '关闭支付', 'trade', 'payment', 'close_self', 0, 1, 0, 0, 1, 22, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (23, 'P023', 'trade:refund:create_self', '申请退款', 'trade', 'refund', 'create_self', 0, 1, 0, 0, 1, 23, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (24, 'P024', 'trade:refund:read_self', '退款查看', 'trade', 'refund', 'read_self', 0, 1, 0, 0, 1, 24, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (25, 'P025', 'learning:enrollment:read_self', '我的班次', 'learning', 'enrollment', 'read_self', 0, 1, 0, 0, 1, 25, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (26, 'P026', 'learning:session:read_self', '课次查看', 'learning', 'session', 'read_self', 0, 1, 0, 0, 1, 26, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (27, 'P027', 'learning:progress:read_self', '学习进度', 'learning', 'progress', 'read_self', 0, 1, 0, 0, 1, 27, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (28, 'P028', 'learning:video:read_self', '视频与章节', 'learning', 'video', 'read_self', 0, 1, 0, 0, 1, 28, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (29, 'P029', 'learning:video:history_self', '播放记录', 'learning', 'video', 'history_self', 0, 1, 0, 0, 1, 29, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (30, 'P030', 'learning:homework:read_self', '作业查看', 'learning', 'homework', 'read_self', 0, 1, 0, 0, 1, 30, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (31, 'P031', 'learning:exam:read_self', '考试查看', 'learning', 'exam', 'read_self', 0, 1, 0, 0, 1, 31, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (32, 'P032', 'interaction:review:create_self', '提交评价', 'interaction', 'review', 'create_self', 0, 1, 0, 0, 1, 32, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (33, 'P033', 'service:ticket:create_self', '创建工单', 'service', 'ticket', 'create_self', 0, 1, 0, 0, 1, 33, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (34, 'P034', 'service:ticket:read_self', '我的工单', 'service', 'ticket', 'read_self', 0, 1, 0, 0, 1, 34, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (35, 'P035', 'service:survey:create_self', '提交满意度', 'service', 'survey', 'create_self', 0, 1, 0, 0, 1, 35, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (36, 'P036', 'service:ticket:read_scope', '范围内工单查看', 'service', 'ticket', 'read_scope', 0, 0, 1, 0, 1, 36, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (37, 'P037', 'service:ticket:assign', '工单指派', 'service', 'ticket', 'assign', 0, 0, 0, 0, 1, 37, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (38, 'P038', 'service:ticket:close', '工单结案', 'service', 'ticket', 'close', 0, 0, 0, 0, 1, 38, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (39, 'P039', 'service:ticket:follow:write', '追加跟进记录', 'service', 'ticket:follow', 'write', 0, 0, 0, 0, 1, 39, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (40, 'P040', 'trade:refund:read_scope', '范围内退款查看', 'trade', 'refund', 'read_scope', 0, 0, 1, 0, 1, 40, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (41, 'P041', 'trade:refund:approve', '退款审批通过', 'trade', 'refund', 'approve', 0, 0, 0, 0, 1, 41, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (42, 'P042', 'trade:refund:reject', '退款驳回', 'trade', 'refund', 'reject', 0, 0, 0, 0, 1, 42, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (43, 'P043', 'trade:refund:payout', '退款打款确认', 'trade', 'refund', 'payout', 0, 0, 0, 0, 1, 43, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (44, 'P044', 'marketing:consultation:assign', '咨询分配改派', 'marketing', 'consultation', 'assign', 0, 0, 0, 0, 1, 44, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (45, 'P045', 'user:student_profile:read_scope', '范围内学员档案查看', 'user', 'student_profile', 'read_scope', 0, 0, 1, 0, 1, 45, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (46, 'P046', 'system:user:create', '创建用户', 'system', 'user', 'create', 0, 0, 0, 1, 1, 46, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (47, 'P047', 'system:user:read', '查看用户', 'system', 'user', 'read', 0, 0, 0, 1, 1, 47, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (48, 'P048', 'system:user:update_status', '启用停用用户', 'system', 'user', 'update_status', 0, 0, 0, 1, 1, 48, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (49, 'P049', 'system:user:assign_role', '授予撤销角色', 'system', 'user', 'assign_role', 0, 0, 0, 1, 1, 49, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (50, 'P050', 'system:role:read', '查看角色', 'system', 'role', 'read', 0, 0, 0, 1, 1, 50, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (51, 'P051', 'system:role:update_permissions', '配置角色权限', 'system', 'role', 'update_permissions', 0, 0, 0, 1, 1, 51, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (52, 'P052', 'system:permission:read', '查看权限点', 'system', 'permission', 'read', 0, 0, 0, 1, 1, 52, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (53, 'P053', 'system:role:write', '创建修改角色', 'system', 'role', 'write', 0, 0, 0, 1, 1, 53, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_permission` (id, permission_no, permission_code, permission_name, domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin, is_builtin, sort_no, yn, created_at, updated_at) VALUES (54, 'P054', 'system:audit_log:read', '查看鉴权审计', 'system', 'audit_log', 'read', 0, 0, 0, 1, 1, 54, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;

-- 8 个预置角色（scope_type 为默认范围，max_scope_type 为可授予上限，附录 D.2）
INSERT INTO `sys_role` (id, role_code, role_name, scope_type, max_scope_type, is_builtin, sort_no, remark, yn, created_at, updated_at) VALUES (1, 'student', '学员', 'self', 'self', 1, 1, '仅本人数据', 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role` (id, role_code, role_name, scope_type, max_scope_type, is_builtin, sort_no, remark, yn, created_at, updated_at) VALUES (2, 'teacher', '讲师', 'self', 'campus', 1, 2, '自助域 + 范围内学员档案查看', 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role` (id, role_code, role_name, scope_type, max_scope_type, is_builtin, sort_no, remark, yn, created_at, updated_at) VALUES (3, 'academic', '教务', 'institution', 'institution', 1, 3, '自助域 + 工单查看/跟进、学员档案', 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role` (id, role_code, role_name, scope_type, max_scope_type, is_builtin, sort_no, remark, yn, created_at, updated_at) VALUES (4, 'sales', '销售', 'campus', 'campus', 1, 4, '自助域 + 咨询分配、学员档案', 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role` (id, role_code, role_name, scope_type, max_scope_type, is_builtin, sort_no, remark, yn, created_at, updated_at) VALUES (5, 'service', '客服', 'campus', 'institution', 1, 5, '自助域 + 工单与退款的读/审批/驳回/指派（不含打款）', 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role` (id, role_code, role_name, scope_type, max_scope_type, is_builtin, sort_no, remark, yn, created_at, updated_at) VALUES (6, 'operations', '运营', 'institution', 'institution', 1, 6, '自助域 + 工单指派、退款打款、咨询分配、用户查看、权限点查看', 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role` (id, role_code, role_name, scope_type, max_scope_type, is_builtin, sort_no, remark, yn, created_at, updated_at) VALUES (7, 'management', '机构管理者', 'institution', 'institution', 1, 7, '作业域全量 + 账号与角色管理（不含矩阵改写与审计）', 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role` (id, role_code, role_name, scope_type, max_scope_type, is_builtin, sort_no, remark, yn, created_at, updated_at) VALUES (8, 'platform_admin', '平台超管', 'all', 'all', 1, 8, '全部 54 个权限点', 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;

-- 318 条绑定（32+33+35+34+41+40+49+54）；唯一键 (role_id, permission_id) 即幂等
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (1, 1, 4, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (2, 1, 5, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (3, 1, 6, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (4, 1, 7, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (5, 1, 8, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (6, 1, 9, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (7, 1, 10, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (8, 1, 11, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (9, 1, 12, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (10, 1, 13, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (11, 1, 14, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (12, 1, 15, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (13, 1, 16, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (14, 1, 17, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (15, 1, 18, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (16, 1, 19, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (17, 1, 20, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (18, 1, 21, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (19, 1, 22, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (20, 1, 23, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (21, 1, 24, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (22, 1, 25, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (23, 1, 26, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (24, 1, 27, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (25, 1, 28, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (26, 1, 29, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (27, 1, 30, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (28, 1, 31, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (29, 1, 32, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (30, 1, 33, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (31, 1, 34, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (32, 1, 35, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (33, 2, 4, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (34, 2, 5, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (35, 2, 6, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (36, 2, 7, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (37, 2, 8, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (38, 2, 9, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (39, 2, 10, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (40, 2, 11, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (41, 2, 12, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (42, 2, 13, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (43, 2, 14, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (44, 2, 15, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (45, 2, 16, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (46, 2, 17, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (47, 2, 18, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (48, 2, 19, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (49, 2, 20, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (50, 2, 21, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (51, 2, 22, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (52, 2, 23, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (53, 2, 24, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (54, 2, 25, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (55, 2, 26, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (56, 2, 27, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (57, 2, 28, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (58, 2, 29, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (59, 2, 30, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (60, 2, 31, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (61, 2, 32, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (62, 2, 33, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (63, 2, 34, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (64, 2, 35, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (65, 2, 45, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (66, 3, 4, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (67, 3, 5, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (68, 3, 6, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (69, 3, 7, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (70, 3, 8, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (71, 3, 9, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (72, 3, 10, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (73, 3, 11, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (74, 3, 12, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (75, 3, 13, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (76, 3, 14, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (77, 3, 15, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (78, 3, 16, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (79, 3, 17, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (80, 3, 18, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (81, 3, 19, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (82, 3, 20, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (83, 3, 21, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (84, 3, 22, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (85, 3, 23, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (86, 3, 24, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (87, 3, 25, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (88, 3, 26, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (89, 3, 27, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (90, 3, 28, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (91, 3, 29, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (92, 3, 30, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (93, 3, 31, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (94, 3, 32, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (95, 3, 33, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (96, 3, 34, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (97, 3, 35, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (98, 3, 36, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (99, 3, 39, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (100, 3, 45, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (101, 4, 4, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (102, 4, 5, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (103, 4, 6, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (104, 4, 7, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (105, 4, 8, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (106, 4, 9, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (107, 4, 10, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (108, 4, 11, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (109, 4, 12, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (110, 4, 13, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (111, 4, 14, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (112, 4, 15, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (113, 4, 16, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (114, 4, 17, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (115, 4, 18, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (116, 4, 19, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (117, 4, 20, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (118, 4, 21, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (119, 4, 22, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (120, 4, 23, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (121, 4, 24, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (122, 4, 25, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (123, 4, 26, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (124, 4, 27, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (125, 4, 28, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (126, 4, 29, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (127, 4, 30, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (128, 4, 31, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (129, 4, 32, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (130, 4, 33, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (131, 4, 34, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (132, 4, 35, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (133, 4, 44, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (134, 4, 45, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (135, 5, 4, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (136, 5, 5, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (137, 5, 6, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (138, 5, 7, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (139, 5, 8, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (140, 5, 9, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (141, 5, 10, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (142, 5, 11, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (143, 5, 12, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (144, 5, 13, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (145, 5, 14, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (146, 5, 15, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (147, 5, 16, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (148, 5, 17, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (149, 5, 18, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (150, 5, 19, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (151, 5, 20, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (152, 5, 21, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (153, 5, 22, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (154, 5, 23, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (155, 5, 24, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (156, 5, 25, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (157, 5, 26, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (158, 5, 27, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (159, 5, 28, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (160, 5, 29, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (161, 5, 30, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (162, 5, 31, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (163, 5, 32, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (164, 5, 33, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (165, 5, 34, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (166, 5, 35, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (167, 5, 36, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (168, 5, 37, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (169, 5, 38, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (170, 5, 39, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (171, 5, 40, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (172, 5, 41, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (173, 5, 42, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (174, 5, 44, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (175, 5, 45, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (176, 6, 4, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (177, 6, 5, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (178, 6, 6, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (179, 6, 7, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (180, 6, 8, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (181, 6, 9, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (182, 6, 10, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (183, 6, 11, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (184, 6, 12, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (185, 6, 13, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (186, 6, 14, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (187, 6, 15, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (188, 6, 16, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (189, 6, 17, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (190, 6, 18, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (191, 6, 19, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (192, 6, 20, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (193, 6, 21, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (194, 6, 22, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (195, 6, 23, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (196, 6, 24, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (197, 6, 25, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (198, 6, 26, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (199, 6, 27, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (200, 6, 28, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (201, 6, 29, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (202, 6, 30, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (203, 6, 31, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (204, 6, 32, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (205, 6, 33, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (206, 6, 34, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (207, 6, 35, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (208, 6, 36, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (209, 6, 37, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (210, 6, 40, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (211, 6, 43, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (212, 6, 44, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (213, 6, 45, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (214, 6, 47, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (215, 6, 52, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (216, 7, 4, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (217, 7, 5, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (218, 7, 6, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (219, 7, 7, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (220, 7, 8, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (221, 7, 9, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (222, 7, 10, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (223, 7, 11, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (224, 7, 12, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (225, 7, 13, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (226, 7, 14, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (227, 7, 15, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (228, 7, 16, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (229, 7, 17, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (230, 7, 18, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (231, 7, 19, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (232, 7, 20, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (233, 7, 21, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (234, 7, 22, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (235, 7, 23, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (236, 7, 24, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (237, 7, 25, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (238, 7, 26, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (239, 7, 27, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (240, 7, 28, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (241, 7, 29, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (242, 7, 30, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (243, 7, 31, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (244, 7, 32, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (245, 7, 33, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (246, 7, 34, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (247, 7, 35, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (248, 7, 36, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (249, 7, 37, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (250, 7, 38, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (251, 7, 39, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (252, 7, 40, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (253, 7, 41, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (254, 7, 42, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (255, 7, 43, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (256, 7, 44, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (257, 7, 45, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (258, 7, 46, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (259, 7, 47, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (260, 7, 48, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (261, 7, 49, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (262, 7, 50, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (263, 7, 52, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (264, 7, 54, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (265, 8, 1, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (266, 8, 2, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (267, 8, 3, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (268, 8, 4, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (269, 8, 5, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (270, 8, 6, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (271, 8, 7, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (272, 8, 8, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (273, 8, 9, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (274, 8, 10, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (275, 8, 11, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (276, 8, 12, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (277, 8, 13, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (278, 8, 14, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (279, 8, 15, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (280, 8, 16, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (281, 8, 17, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (282, 8, 18, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (283, 8, 19, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (284, 8, 20, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (285, 8, 21, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (286, 8, 22, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (287, 8, 23, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (288, 8, 24, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (289, 8, 25, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (290, 8, 26, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (291, 8, 27, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (292, 8, 28, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (293, 8, 29, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (294, 8, 30, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (295, 8, 31, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (296, 8, 32, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (297, 8, 33, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (298, 8, 34, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (299, 8, 35, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (300, 8, 36, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (301, 8, 37, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (302, 8, 38, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (303, 8, 39, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (304, 8, 40, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (305, 8, 41, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (306, 8, 42, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (307, 8, 43, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (308, 8, 44, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (309, 8, 45, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (310, 8, 46, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (311, 8, 47, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (312, 8, 48, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (313, 8, 49, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (314, 8, 50, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (315, 8, 51, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (316, 8, 52, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (317, 8, 53, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_role_permission` (id, role_id, permission_id, created_at) VALUES (318, 8, 54, '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;

-- 10 条生效授予（含 70002 的两个机构各一条）+ 1 条已撤销授予（70010 故意不授予）
INSERT INTO `sys_user_role` (id, user_id, role_id, scope_type, scope_id, granted_by, granted_at, revoked_at, revoke_reason, created_at, updated_at) VALUES (1, 70001, 8, 'all', 0, NULL, '2026-12-01 09:00:00', '9999-12-31 23:59:59', NULL, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_user_role` (id, user_id, role_id, scope_type, scope_id, granted_by, granted_at, revoked_at, revoke_reason, created_at, updated_at) VALUES (2, 70002, 7, 'institution', 1, 70001, '2026-12-01 09:00:00', '9999-12-31 23:59:59', NULL, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_user_role` (id, user_id, role_id, scope_type, scope_id, granted_by, granted_at, revoked_at, revoke_reason, created_at, updated_at) VALUES (3, 70003, 6, 'institution', 1, 70001, '2026-12-01 09:00:00', '9999-12-31 23:59:59', NULL, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_user_role` (id, user_id, role_id, scope_type, scope_id, granted_by, granted_at, revoked_at, revoke_reason, created_at, updated_at) VALUES (4, 70004, 5, 'campus', 1, 70001, '2026-12-01 09:00:00', '9999-12-31 23:59:59', NULL, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_user_role` (id, user_id, role_id, scope_type, scope_id, granted_by, granted_at, revoked_at, revoke_reason, created_at, updated_at) VALUES (5, 70005, 4, 'campus', 1, 70001, '2026-12-01 09:00:00', '9999-12-31 23:59:59', NULL, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_user_role` (id, user_id, role_id, scope_type, scope_id, granted_by, granted_at, revoked_at, revoke_reason, created_at, updated_at) VALUES (6, 70006, 3, 'institution', 1, 70001, '2026-12-01 09:00:00', '9999-12-31 23:59:59', NULL, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_user_role` (id, user_id, role_id, scope_type, scope_id, granted_by, granted_at, revoked_at, revoke_reason, created_at, updated_at) VALUES (7, 70007, 2, 'campus', 1, 70001, '2026-12-01 09:00:00', '9999-12-31 23:59:59', NULL, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_user_role` (id, user_id, role_id, scope_type, scope_id, granted_by, granted_at, revoked_at, revoke_reason, created_at, updated_at) VALUES (11, 70002, 7, 'institution', 2, 70001, '2026-12-01 09:00:00', '9999-12-31 23:59:59', NULL, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_user_role` (id, user_id, role_id, scope_type, scope_id, granted_by, granted_at, revoked_at, revoke_reason, created_at, updated_at) VALUES (8, 70008, 1, 'self', 0, NULL, '2026-12-01 09:00:00', '9999-12-31 23:59:59', NULL, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_user_role` (id, user_id, role_id, scope_type, scope_id, granted_by, granted_at, revoked_at, revoke_reason, created_at, updated_at) VALUES (9, 70009, 1, 'self', 0, NULL, '2026-12-01 09:00:00', '9999-12-31 23:59:59', NULL, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_user_role` (id, user_id, role_id, scope_type, scope_id, granted_by, granted_at, revoked_at, revoke_reason, created_at, updated_at) VALUES (10, 70004, 6, 'institution', 1, 70001, '2026-10-01 09:00:00', '2026-10-20 09:00:00', '岗位调整，转客服', '2026-10-01 09:00:00', '2026-10-01 09:00:00') ON CONFLICT DO NOTHING;

-- ============================================================================
-- 第 5 段 · 演示用业务闭环与审计样例（可整段删除）
--   只为把界面点亮、并让「数据范围判定」有真实行可判：
--   一笔已支付订单 -> 一条报名关系 -> 一张工单。金额满足 BR-01 恒等（应付 = 原价 - 优惠）
-- ============================================================================

-- 2 个课程系列（JSON 列由 CHECK(json_valid()) 兜住格式）
INSERT INTO `series` (id, institution_id, delivery_mode, series_code, series_name, description, cover_url, target_learner_identity_codes, target_learning_goal_codes, target_grade_codes, sale_status, created_by, created_at, updated_at) VALUES (1, 1, 'online_live', 'SER000001', '数据分析就业班（第 6 期）', '16 周项目制，覆盖 SQL / Python / 可视化 / 面试复盘。', NULL, '["worker"]', '["employment","promotion"]', '[]', 'on_sale', 70001, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `series` (id, institution_id, delivery_mode, series_code, series_name, description, cover_url, target_learner_identity_codes, target_learning_goal_codes, target_grade_codes, sale_status, created_by, created_at, updated_at) VALUES (2, 1, 'offline_face_to_face', 'SER000002', '初三物理冲刺班', '线下小班，针对中考力学与电学专题。', NULL, '["student"]', '["exam"]', '["grade_9"]', 'on_sale', 70001, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;

-- 系列-分类关系
INSERT INTO `series_category_rel` (id, series_id, category_id, sort_no, created_at, updated_at) VALUES (1, 1, 9, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `series_category_rel` (id, series_id, category_id, sort_no, created_at, updated_at) VALUES (2, 2, 7, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;

-- 2 个班次（分属两家机构：用于演示 campus / institution / all 三档范围差异）
INSERT INTO `series_cohort` (id, institution_id, series_id, campus_id, head_teacher_id, cohort_code, cohort_name, sale_price, max_student_count, current_student_count, yn, start_date, end_date, created_at, updated_at) VALUES (1, 1, 1, 1, 7, 'COH000001', '数据分析 6 期 · 望京晚班', 6800.0, 30, 1, 1, '2026-12-10', '2027-04-10', '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `series_cohort` (id, institution_id, series_id, campus_id, head_teacher_id, cohort_code, cohort_name, sale_price, max_student_count, current_student_count, yn, start_date, end_date, created_at, updated_at) VALUES (2, 2, 2, 3, 8, 'COH000002', '初三物理冲刺 · 海淀周末班', 3200.0, 20, 0, 1, '2027-01-05', '2027-06-20', '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;

-- 班次模块（stage_no 唯一）
INSERT INTO `series_cohort_course` (id, cohort_id, module_code, module_name, description, lesson_count, total_hours, stage_no, start_date, end_date, created_at, updated_at) VALUES (1, 1, 'M001', '数据分析基础与 SQL', '环境准备、SQL 基础、多表连接、窗口函数', 16, 32.0, 1, '2026-12-10', '2027-01-10', '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;

-- 2 个课次
INSERT INTO `series_cohort_session` (id, series_cohort_course_id, room_id, session_no, session_title, teaching_status, checkin_required, teaching_date, start_time, end_time, created_at, updated_at) VALUES (1, 1, 2, 1, '环境准备与 SQL 入门', 'finished', 1, '2026-12-10', '19:30:00', '21:30:00', '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;
INSERT INTO `series_cohort_session` (id, series_cohort_course_id, room_id, session_no, session_title, teaching_status, checkin_required, teaching_date, start_time, end_time, created_at, updated_at) VALUES (2, 1, 2, 2, '多表连接与窗口函数', 'scheduled', 1, '2026-12-13', '19:30:00', '21:30:00', '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;

-- 一笔已支付订单（6800.00 = 6800.00 - 0.00，BR-01 金额恒等）
INSERT INTO `order` (id, institution_id, order_no, user_id, student_id, coupon_receive_record_id, order_source_channel_id, order_status, total_amount, discount_amount, payable_amount, paid_amount, refund_amount, remark, paid_at, cancel_at, created_at, updated_at) VALUES (1, 1, 'ORD20261201001', 70008, 1, NULL, 1, 'paid', 6800.0, 0.0, 6800.0, 6800.0, NULL, NULL, '2026-12-01 10:05:00', NULL, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;

-- 订单明细（service_period_days 固定 90 天）
INSERT INTO `order_item` (id, institution_id, order_id, user_id, student_id, cohort_id, order_item_status, item_name, unit_price, discount_amount, payable_amount, service_period_days, created_at, updated_at) VALUES (1, 1, 1, 70008, 1, 1, 'active', '数据分析就业班（第 6 期）· 望京晚班', 6800.0, 0.0, 6800.0, 90, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;

-- 支付流水（回调三一致校验的落库形态）
INSERT INTO `payment_record` (id, institution_id, order_id, payment_no, payment_channel, payment_status, amount, third_party_trade_no, refund_amount, paid_at, refund_at, created_at, updated_at) VALUES (1, 1, 1, 'PAY20261201001', 'wechat_pay', 'success', 6800.0, 'WX2026120100001', NULL, '2026-12-01 10:05:00', NULL, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;

-- 报名关系（学习权限的唯一来源；Q-03 修复后应在回调事务内建立）
INSERT INTO `student_cohort_rel` (id, institution_id, user_id, student_id, cohort_id, order_item_id, enroll_status, enroll_at, completed_at, cancelled_at, created_at, updated_at) VALUES (1, 1, 70008, 1, 1, 1, 'active', '2026-12-01 10:05:00', NULL, NULL, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;

-- 一张处理中的工单（指派给 70004 客服，用于演示 campus 档可见/跨机构不可见）
INSERT INTO `service_ticket` (id, institution_id, ticket_no, user_id, student_id, order_item_id, refund_request_id, ticket_type, ticket_source, priority_level, ticket_status, assignee_user_id, title, ticket_content, yn, first_response_at, closed_at, created_at, updated_at) VALUES (1, 1, 'TK20261201001', 70008, 1, 1, NULL, 'course_service', 'app', 'normal', 'processing', 70004, '想知道课表能否调换到周末班', '平日晚上时间冲突，希望换到周末班次，是否可以补差价。', 1, '2026-12-01 11:00:00', NULL, '2026-12-01 09:00:00', '2026-12-01 09:00:00') ON CONFLICT DO NOTHING;

-- 5 条审计样例，覆盖 no_role / missing_permission / scope_denied / allow 四种结果组合
INSERT INTO `sys_auth_audit_log` (id, user_id, institution_id, request_id, http_method, path_template, required_permission, result, deny_type, detail, client_ip, created_at) VALUES (1, 70010, 1, 'req-demo-0001', 'GET', '/api/v1/users', 'system:user:read', 'deny', 'no_role', '该账号无任何生效角色', '127.0.0.1', '2026-12-01 11:10:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_auth_audit_log` (id, user_id, institution_id, request_id, http_method, path_template, required_permission, result, deny_type, detail, client_ip, created_at) VALUES (2, 70008, 1, 'req-demo-0002', 'GET', '/api/v1/users', 'system:user:read', 'deny', 'missing_permission', '缺 system:user:read', '127.0.0.1', '2026-12-01 11:12:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_auth_audit_log` (id, user_id, institution_id, request_id, http_method, path_template, required_permission, result, deny_type, detail, client_ip, created_at) VALUES (3, 70009, 2, 'req-demo-0003', 'GET', '/api/v1/users/70008', 'system:user:read', 'deny', 'scope_denied', '目标不在数据范围内', '127.0.0.1', '2026-12-01 11:15:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_auth_audit_log` (id, user_id, institution_id, request_id, http_method, path_template, required_permission, result, deny_type, detail, client_ip, created_at) VALUES (4, 70002, 1, 'req-demo-0004', 'GET', '/api/v1/users', 'system:user:read', 'allow', NULL, NULL, '127.0.0.1', '2026-12-01 11:20:00') ON CONFLICT DO NOTHING;
INSERT INTO `sys_auth_audit_log` (id, user_id, institution_id, request_id, http_method, path_template, required_permission, result, deny_type, detail, client_ip, created_at) VALUES (5, 70004, 1, 'req-demo-0005', 'GET', '/api/v1/auth-audit-logs', 'system:audit_log:read', 'deny', 'missing_permission', '缺 system:audit_log:read', '127.0.0.1', '2026-12-01 11:25:00') ON CONFLICT DO NOTHING;

COMMIT;

PRAGMA foreign_keys = ON;

-- ============================================================================
-- 自检（人工核对用，可直接粘贴执行）：
--   SELECT COUNT(*) FROM sys_permission;                                  -- 54
--   SELECT COUNT(*) FROM sys_role;                                        -- 8
--   SELECT COUNT(*) FROM sys_role_permission;                             -- 318
--   SELECT COUNT(*) FROM sys_user_role WHERE revoked_at = '9999-12-31 23:59:59';  -- 10
--   PRAGMA foreign_key_check;                                             -- 空
-- ============================================================================
