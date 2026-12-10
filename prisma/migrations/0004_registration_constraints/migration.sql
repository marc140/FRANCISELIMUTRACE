CREATE INDEX "Student_county_idx" ON "Student"("county");
CREATE INDEX "Student_subCounty_idx" ON "Student"("subCounty");
CREATE INDEX "Institution_county_idx" ON "Institution"("county");
CREATE INDEX "Institution_subCounty_idx" ON "Institution"("subCounty");
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");
