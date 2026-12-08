SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;
START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY;

SELECT JSON_OBJECT('type', 'source', 'version', 1, 'sourceId', source_id)
FROM pollify_sync_identity
WHERE id = 1;

SELECT JSON_OBJECT(
  'type', 'instructor',
  'id', i.id,
  'fullName', i.full_name,
  'email', i.email,
  'isActive', CAST(i.is_active AS UNSIGNED),
  'mustChangePassword', CAST(i.must_change_password AS UNSIGNED),
  'createdAt', DATE_FORMAT(i.created_at, '%Y-%m-%dT%H:%i:%sZ'),
  'lastLoginAt', DATE_FORMAT(i.last_login_at, '%Y-%m-%dT%H:%i:%sZ'),
  'classroomCount', (SELECT COUNT(*) FROM classrooms c WHERE c.instructor_id = i.id),
  'activeSessions', (SELECT COUNT(*) FROM instructor_sessions s WHERE s.instructor_id = i.id AND s.expires_at > UTC_TIMESTAMP()),
  'hasHistory', CAST((
    EXISTS(SELECT 1 FROM classrooms c WHERE c.instructor_id = i.id)
    OR EXISTS(SELECT 1 FROM retake_authorizations r WHERE r.authorized_by = i.id)
    OR EXISTS(SELECT 1 FROM registered_devices d WHERE d.instructor_id = i.id)
  ) AS UNSIGNED)
)
FROM instructors i
ORDER BY i.id;

SELECT JSON_OBJECT('type', 'receipt', 'id', id, 'result', result, 'message', message)
FROM instructor_change_receipts
ORDER BY id;

SELECT JSON_OBJECT('type', 'end');
COMMIT;
