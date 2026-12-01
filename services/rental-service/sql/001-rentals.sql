CREATE TABLE IF NOT EXISTS rentals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    property_id UUID NOT NULL,
    tenant_id UUID NOT NULL,
    landlord_id UUID NOT NULL,
    tenant_name VARCHAR(100) NOT NULL,
    property_title VARCHAR(120) NOT NULL,
    property_location VARCHAR(160) NOT NULL,
    monthly_rent INTEGER NOT NULL CHECK (monthly_rent BETWEEN 1 AND 10000000),
    message VARCHAR(1000) NOT NULL DEFAULT '',
    status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
    decision_reason VARCHAR(30),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (tenant_id <> landlord_id),
    CHECK (decision_reason IS NULL OR (status = 'rejected' AND decision_reason = 'another_approved'))
);

CREATE INDEX IF NOT EXISTS rentals_tenant_idx ON rentals (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS rentals_landlord_idx ON rentals (landlord_id, created_at DESC);
CREATE INDEX IF NOT EXISTS rentals_property_idx ON rentals (property_id);

-- Один арендатор не может иметь две активные заявки на один объект.
CREATE UNIQUE INDEX IF NOT EXISTS rentals_active_tenant_property_idx
    ON rentals (property_id, tenant_id) WHERE status IN ('pending', 'approved');

-- Одно объявление может завершиться только одной одобренной заявкой.
CREATE UNIQUE INDEX IF NOT EXISTS rentals_approved_property_idx
    ON rentals (property_id) WHERE status = 'approved';
