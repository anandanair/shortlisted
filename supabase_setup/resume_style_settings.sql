-- Resume Style Settings Table Migration
-- Stores the user's active resume design / template preferences.

CREATE TABLE IF NOT EXISTS "public"."resume_style_settings" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL PRIMARY KEY,
    "name" "text" NOT NULL DEFAULT 'Pure Monochrome',
    "preset" "text" NOT NULL DEFAULT 'pure_monochrome',
    "is_active" boolean DEFAULT true,
    "theme_config" "jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT now(),
    "updated_at" timestamp with time zone DEFAULT now()
);

ALTER TABLE "public"."resume_style_settings" OWNER TO "postgres";
ALTER TABLE "public"."resume_style_settings" ENABLE ROW LEVEL SECURITY;

GRANT ALL ON TABLE "public"."resume_style_settings" TO "anon";
GRANT ALL ON TABLE "public"."resume_style_settings" TO "authenticated";
GRANT ALL ON TABLE "public"."resume_style_settings" TO "service_role";

-- Seed with initial default Pure Monochrome theme
INSERT INTO "public"."resume_style_settings" ("name", "preset", "is_active", "theme_config")
VALUES (
    'Pure Monochrome',
    'pure_monochrome',
    true,
    '{
      "preset": "pure_monochrome",
      "typography": {
        "fontFamily": "Helvetica",
        "headingFontFamily": "same",
        "fontSizeScale": "normal",
        "lineSpacing": "normal",
        "headingCase": "uppercase",
        "nameCase": "uppercase"
      },
      "colors": {
        "primary": "#000000",
        "secondary": "#262626",
        "text": "#171717",
        "light": "#525252",
        "divider": "#000000",
        "colorMode": "accent"
      },
      "layout": {
        "pageSize": "letter",
        "headerAlignment": "left",
        "headerStyle": "stacked_left",
        "showHeaderDivider": false,
        "contactSeparator": "|",
        "showDividers": true,
        "dividerThickness": 1,
        "dividerStyle": "solid",
        "skillsLayout": "grid_3col",
        "skillsSeparator": "•",
        "margins": "normal",
        "headingStyle": "underline",
        "bulletSymbol": "•",
        "entryHeaderLayout": "title_first",
        "datePlacement": "right",
        "dateSeparator": "-",
        "showTechnologiesLabel": true,
        "sectionOrder": [
          "summary",
          "skills",
          "experience",
          "education",
          "projects",
          "certifications",
          "languages"
        ]
      }
    }'::jsonb
)
ON CONFLICT DO NOTHING;
