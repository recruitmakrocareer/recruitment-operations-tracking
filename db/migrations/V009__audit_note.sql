-- free-text reason shown next to an audit row (e.g. "ล้างเพราะเปลี่ยน Plan")
ALTER TABLE vm.audit_log ADD note nvarchar(300) NULL;
