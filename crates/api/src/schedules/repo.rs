//! Loading and saving schedules. Turns database rows into an engine [`ScheduleSpec`].

use std::collections::HashMap;

use chrono::{DateTime, Utc};
use chrono_tz::Tz;
use serde::Serialize;
use serde_json::json;
use sqlx::{PgExecutor, Postgres, Transaction};
use uuid::Uuid;

use super::engine::{Layer, Override, RotationUnit, RotationVersion, ScheduleSpec};
use crate::{
    audit,
    error::{AppError, AppResult},
};

#[derive(Clone, Debug, Serialize, sqlx::FromRow)]
pub struct ScheduleRow {
    pub id: Uuid,
    pub organization_id: Uuid,
    pub team_id: Option<Uuid>,
    pub name: String,
    pub description: String,
    pub timezone: String,
    pub start_at: DateTime<Utc>,
    pub end_at: Option<DateTime<Utc>>,
    pub status: String,
    pub reminder_offsets_minutes: Vec<i32>,
    pub notify_on_boundary: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

impl ScheduleRow {
    pub fn tz(&self) -> Tz {
        self.timezone.parse().unwrap_or(chrono_tz::UTC)
    }
}

#[derive(Clone, Debug, Serialize)]
pub struct VersionView {
    pub id: Uuid,
    pub effective_from: DateTime<Utc>,
    pub interval: u32,
    pub unit: RotationUnit,
    pub primary: Vec<Uuid>,
    pub secondary: Vec<Uuid>,
    /// Where each layer picks up its turn order: shift n belongs to participant (n + offset) mod count.
    pub primary_offset: u32,
    pub secondary_offset: u32,
    pub created_at: DateTime<Utc>,
}

impl VersionView {
    pub fn to_engine(&self) -> RotationVersion {
        RotationVersion {
            effective_from: self.effective_from,
            interval: self.interval,
            unit: self.unit,
            primary: self.primary.clone(),
            secondary: self.secondary.clone(),
            primary_offset: self.primary_offset,
            secondary_offset: self.secondary_offset,
        }
    }
}

#[derive(Clone, Debug, Serialize, sqlx::FromRow)]
pub struct OverrideRow {
    pub id: Uuid,
    pub layer: String,
    pub user_id: Uuid,
    pub start_at: DateTime<Utc>,
    pub end_at: DateTime<Utc>,
    pub reason: String,
    pub created_at: DateTime<Utc>,
    pub created_by: Option<Uuid>,
    pub canceled_at: Option<DateTime<Utc>>,
}

pub struct LoadedSchedule {
    pub row: ScheduleRow,
    pub versions: Vec<VersionView>,
    pub overrides: Vec<OverrideRow>,
    pub spec: ScheduleSpec,
}

pub const SCHEDULE_COLUMNS: &str =
    "id, organization_id, team_id, name, description, timezone, start_at, end_at, status, reminder_offsets_minutes, notify_on_boundary, created_at, updated_at";

pub async fn load_versions(conn: &mut sqlx::PgConnection, schedule_ids: &[Uuid]) -> sqlx::Result<HashMap<Uuid, Vec<VersionView>>> {
    let versions: Vec<(Uuid, Uuid, DateTime<Utc>, i32, String, i32, i32, DateTime<Utc>)> = sqlx::query_as(
        "SELECT id, schedule_id, effective_from, rotation_interval, rotation_unit, primary_offset, secondary_offset, created_at FROM schedule_versions
         WHERE schedule_id = ANY($1) ORDER BY effective_from",
    )
    .bind(schedule_ids)
    .fetch_all(&mut *conn)
    .await?;
    let version_ids: Vec<Uuid> = versions.iter().map(|v| v.0).collect();
    let participants: Vec<(Uuid, String, Uuid)> =
        sqlx::query_as("SELECT version_id, layer, user_id FROM schedule_rotation_participants WHERE version_id = ANY($1) ORDER BY version_id, layer, position")
            .bind(&version_ids)
            .fetch_all(&mut *conn)
            .await?;
    let mut by_version: HashMap<Uuid, (Vec<Uuid>, Vec<Uuid>)> = HashMap::new();
    for (version_id, layer, user_id) in participants {
        let entry = by_version.entry(version_id).or_default();
        match Layer::parse(&layer) {
            Some(Layer::Primary) => entry.0.push(user_id),
            Some(Layer::Secondary) => entry.1.push(user_id),
            None => {}
        }
    }
    let mut out: HashMap<Uuid, Vec<VersionView>> = HashMap::new();
    for (id, schedule_id, effective_from, interval, unit, primary_offset, secondary_offset, created_at) in versions {
        let (primary, secondary) = by_version.remove(&id).unwrap_or_default();
        out.entry(schedule_id).or_default().push(VersionView {
            id,
            effective_from,
            interval: interval.max(1) as u32,
            unit: RotationUnit::parse(&unit).unwrap_or(RotationUnit::Days),
            primary,
            secondary,
            primary_offset: primary_offset.max(0) as u32,
            secondary_offset: secondary_offset.max(0) as u32,
            created_at,
        });
    }
    Ok(out)
}

pub async fn load_overrides<'e>(db: impl PgExecutor<'e>, schedule_ids: &[Uuid]) -> sqlx::Result<HashMap<Uuid, Vec<OverrideRow>>> {
    let rows: Vec<(Uuid, OverrideRow)> = sqlx::query_as::<_, OverrideWithSchedule>(
        "SELECT schedule_id, id, layer, user_id, start_at, end_at, reason, created_at, created_by, canceled_at FROM schedule_overrides
         WHERE schedule_id = ANY($1) ORDER BY created_at",
    )
    .bind(schedule_ids)
    .fetch_all(db)
    .await?
    .into_iter()
    .map(|r| (r.schedule_id, r.row))
    .collect();
    let mut out: HashMap<Uuid, Vec<OverrideRow>> = HashMap::new();
    for (schedule_id, row) in rows {
        out.entry(schedule_id).or_default().push(row);
    }
    Ok(out)
}

#[derive(sqlx::FromRow)]
struct OverrideWithSchedule {
    schedule_id: Uuid,
    #[sqlx(flatten)]
    row: OverrideRow,
}

pub fn build_spec(row: &ScheduleRow, versions: &[VersionView], overrides: &[OverrideRow]) -> ScheduleSpec {
    ScheduleSpec::new(
        row.tz(),
        row.start_at,
        row.end_at,
        versions.iter().map(VersionView::to_engine).collect(),
        // A cancelled override still covers the part that had already happened when it was
        // cancelled, so cancelling one mid-way never rewrites past shifts.
        overrides
            .iter()
            .filter_map(|o| {
                let end = o.canceled_at.map_or(o.end_at, |c| c.min(o.end_at));
                let layer = Layer::parse(&o.layer)?;
                (end > o.start_at).then_some(Override { id: o.id, layer, user_id: o.user_id, start: o.start_at, end })
            })
            .collect(),
    )
}

/// Load every schedule matching `filter_sql` (which may reference `$1` = organization id).
pub async fn load_many(db: &sqlx::PgPool, organization_id: Uuid, extra_where: &str) -> sqlx::Result<Vec<LoadedSchedule>> {
    let rows: Vec<ScheduleRow> =
        sqlx::query_as(&format!("SELECT {SCHEDULE_COLUMNS} FROM schedules WHERE organization_id = $1 {extra_where} ORDER BY lower(name)"))
            .bind(organization_id)
            .fetch_all(db)
            .await?;
    assemble(db, rows).await
}

pub async fn assemble(db: &sqlx::PgPool, rows: Vec<ScheduleRow>) -> sqlx::Result<Vec<LoadedSchedule>> {
    let ids: Vec<Uuid> = rows.iter().map(|r| r.id).collect();
    let mut conn = db.acquire().await?;
    let mut versions = load_versions(&mut conn, &ids).await?;
    let mut overrides = load_overrides(&mut *conn, &ids).await?;
    Ok(rows
        .into_iter()
        .map(|row| {
            let versions = versions.remove(&row.id).unwrap_or_default();
            let overrides = overrides.remove(&row.id).unwrap_or_default();
            let spec = build_spec(&row, &versions, &overrides);
            LoadedSchedule { row, versions, overrides, spec }
        })
        .collect())
}

pub async fn load_one(db: &sqlx::PgPool, organization_id: Uuid, schedule_id: Uuid) -> AppResult<LoadedSchedule> {
    let row: ScheduleRow = sqlx::query_as(&format!("SELECT {SCHEDULE_COLUMNS} FROM schedules WHERE id = $1 AND organization_id = $2"))
        .bind(schedule_id)
        .bind(organization_id)
        .fetch_optional(db)
        .await?
        .ok_or(AppError::NotFound)?;
    Ok(assemble(db, vec![row]).await?.pop().expect("one schedule"))
}

pub async fn insert_version(tx: &mut Transaction<'_, Postgres>, schedule_id: Uuid, version: &RotationVersion, actor: Option<Uuid>) -> sqlx::Result<Uuid> {
    let version_id: Uuid = sqlx::query_scalar(
        "INSERT INTO schedule_versions (schedule_id, effective_from, rotation_interval, rotation_unit, primary_offset, secondary_offset, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (schedule_id, effective_from) DO UPDATE SET rotation_interval = EXCLUDED.rotation_interval,
             rotation_unit = EXCLUDED.rotation_unit, primary_offset = EXCLUDED.primary_offset,
             secondary_offset = EXCLUDED.secondary_offset, created_by = EXCLUDED.created_by, created_at = now()
         RETURNING id",
    )
    .bind(schedule_id)
    .bind(version.effective_from)
    .bind(version.interval as i32)
    .bind(version.unit.as_str())
    .bind(version.primary_offset as i32)
    .bind(version.secondary_offset as i32)
    .bind(actor)
    .fetch_one(&mut **tx)
    .await?;
    sqlx::query("DELETE FROM schedule_rotation_participants WHERE version_id = $1").bind(version_id).execute(&mut **tx).await?;
    for (layer, list) in [(Layer::Primary, &version.primary), (Layer::Secondary, &version.secondary)] {
        for (position, user_id) in list.iter().enumerate() {
            sqlx::query("INSERT INTO schedule_rotation_participants (version_id, layer, position, user_id) VALUES ($1, $2, $3, $4)")
                .bind(version_id)
                .bind(layer.as_str())
                .bind(position as i32)
                .bind(user_id)
                .execute(&mut **tx)
                .await?;
        }
    }
    Ok(version_id)
}

/// Take a user out of every rotation in the organization from now on. Past shifts are kept by
/// starting a new version at `now`; versions that have not started yet are edited in place. Turns
/// continue: whoever is on call stays, and only a removed person's own shift passes to the next.
/// Future overrides assigned to the user are cancelled.
pub async fn remove_user_from_rotations(tx: &mut Transaction<'_, Postgres>, organization_id: Uuid, user_id: Uuid, actor: Uuid) -> AppResult<()> {
    let now = Utc::now();
    let schedules: Vec<(Uuid, String, bool)> = sqlx::query_as(
        "SELECT DISTINCT s.id, s.name, s.status <> 'archived' AND (s.end_at IS NULL OR s.end_at > now()) FROM schedule_versions v
         JOIN schedule_rotation_participants p ON p.version_id = v.id
         JOIN schedules s ON s.id = v.schedule_id
         WHERE s.organization_id = $1 AND p.user_id = $2",
    )
    .bind(organization_id)
    .bind(user_id)
    .fetch_all(&mut **tx)
    .await?;

    // Wait for edits in progress, so turns continue from the rotation as it really is.
    let ids: Vec<Uuid> = schedules.iter().map(|s| s.0).collect();
    sqlx::query("SELECT id FROM schedules WHERE id = ANY($1) ORDER BY id FOR UPDATE").bind(&ids).execute(&mut **tx).await?;

    // Refuse to leave a running schedule with nobody in its primary rotation: that would
    // silently end on-call coverage.
    let mut uncovered = Vec::new();
    for (schedule_id, name, running) in &schedules {
        let versions = load_versions(tx, &[*schedule_id]).await?.remove(schedule_id).unwrap_or_default();
        let current = versions.iter().rposition(|v| v.effective_from <= now).unwrap_or(0);
        if *running && versions[current..].iter().any(|v| v.primary == [user_id]) {
            uncovered.push(name.clone());
        }
    }
    if !uncovered.is_empty() {
        return Err(AppError::Conflict(format!(
            "this person is the only one in the primary rotation of {}; add someone else to the rotation first",
            uncovered.join(", ")
        )));
    }

    for (schedule_id, _, _) in schedules {
        let row: ScheduleRow =
            sqlx::query_as(&format!("SELECT {SCHEDULE_COLUMNS} FROM schedules WHERE id = $1")).bind(schedule_id).fetch_one(&mut **tx).await?;
        let versions = load_versions(tx, &[schedule_id]).await?.remove(&schedule_id).unwrap_or_default();
        let mut spec = build_spec(&row, &versions, &[]);
        let without = |v: &RotationVersion, from: DateTime<Utc>| {
            let mut v = RotationVersion { effective_from: from, ..v.clone() };
            v.primary.retain(|u| *u != user_id);
            v.secondary.retain(|u| *u != user_id);
            v
        };
        let affected = |v: &RotationVersion| v.primary.contains(&user_id) || v.secondary.contains(&user_id);
        let planned: Vec<RotationVersion> = spec.versions.iter().filter(|v| v.effective_from > now).cloned().collect();
        let mut changed = Vec::new();
        if let Some(v) = spec.versions.iter().rfind(|v| v.effective_from <= now).filter(|v| affected(v)) {
            changed.push(without(v, now));
        }
        // Every later version continues from the one before it, so one change moves them all.
        for v in planned {
            if !changed.is_empty() || affected(&v) {
                changed.push(without(&v, v.effective_from));
            }
        }
        for mut v in changed {
            spec.continue_turns(&mut v);
            insert_version(tx, schedule_id, &v, Some(actor)).await?;
            spec.supersede(v);
        }
        audit::record_tx(tx, Some(organization_id), Some(actor), "schedule.participant_removed", "schedule", Some(schedule_id), json!({ "user_id": user_id }))
            .await?;
    }
    sqlx::query(
        "UPDATE schedule_overrides SET canceled_at = now(), canceled_by = $3
         WHERE user_id = $2 AND canceled_at IS NULL AND end_at > now()
           AND schedule_id IN (SELECT id FROM schedules WHERE organization_id = $1)",
    )
    .bind(organization_id)
    .bind(user_id)
    .bind(actor)
    .execute(&mut **tx)
    .await?;
    Ok(())
}
