CREATE TABLE IF NOT EXISTS properties (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID,
    title VARCHAR(120) NOT NULL CHECK (char_length(btrim(title)) >= 3),
    location VARCHAR(160) NOT NULL CHECK (char_length(btrim(location)) >= 3),
    property_type VARCHAR(20) NOT NULL
        CHECK (property_type IN ('Квартира', 'Студия', 'Пентхаус', 'Апартаменты')),
    monthly_rent INTEGER NOT NULL CHECK (monthly_rent BETWEEN 1 AND 10000000),
    rooms SMALLINT NOT NULL CHECK (rooms BETWEEN 1 AND 20),
    bathrooms SMALLINT NOT NULL CHECK (bathrooms BETWEEN 1 AND 10),
    area NUMERIC(8,2) NOT NULL CHECK (area BETWEEN 1 AND 10000),
    year SMALLINT CHECK (year BETWEEN 1800 AND 2100),
    floor_text VARCHAR(50),
    condition_text VARCHAR(100),
    parking VARCHAR(100),
    description VARCHAR(2000) NOT NULL CHECK (char_length(btrim(description)) >= 10),
    benefits TEXT[] NOT NULL DEFAULT '{}' CHECK (cardinality(benefits) <= 10),
    image_url VARCHAR(2048),
    status VARCHAR(20) NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'archived')),
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK ((is_demo AND owner_id IS NULL) OR (NOT is_demo AND owner_id IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS properties_catalog_idx
    ON properties (property_type, rooms, monthly_rent) WHERE status = 'published';

CREATE INDEX IF NOT EXISTS properties_rent_idx
    ON properties (monthly_rent) WHERE status = 'published';

CREATE INDEX IF NOT EXISTS properties_owner_idx ON properties (owner_id);
