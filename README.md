# Strapi Plugin CSV Exporter

A highly configurable Strapi plugin that allows you to export your content types as CSV files with drag-and-drop interface for column management.

<p align="center">
  <a href="https://www.npmjs.com/package/strapi-plugin-csv-exporter">
    <img src="https://img.shields.io/npm/v/strapi-plugin-csv-exporter?style=flat-square&color=blue" alt="NPM Version" />
  </a>
  <a href="https://github.com/strapi/strapi">
    <img src="https://img.shields.io/badge/strapi-v5.0.0+-green?style=flat-square" alt="Strapi Version" />
  </a>
  <a href="https://github.com/breezertwo/strapi-plugin-csv-exporter/blob/main/LICENSE">
    <img src="https://img.shields.io/npm/l/strapi-plugin-csv-exporter?style=flat-square" alt="License" />
  </a>
</p>

## ✨ Features

- **Easy CSV Export**: Export your Strapi collections to CSV format
- **Interactive Table Preview**: View your data before export in the Admin Panel
- **Flexible Configuration**: Configure which content types, collumns & relations are available for export
- **Settings Page**: Create and edit exports in the Admin Panel, without touching the code
- **Template Columns**: Combine text and fields in one column, e.g. `{title} by {author.name}`
- **Repeatable Components**: Export component fields and their relations, optionally with one row per entry
- **Default Column Order**: Define the initial order of columns, relations & custom columns in the config
- **Drag & Drop Column Reordering**: Reorder columns for both table display and CSV output in the Admin Panel
- **i18n Support**: Export your content types based on your configured locales
- **Permissions**: Enable for selected useres only and respects current user permissions per field & locale
- **Custom Filtering**: Apply optional filters as you would do with Strapi Document API

<img src="https://i.postimg.cc/85fbvXK6/screenshot.png" alt="Strapi Plugin CSV Exporter screenshot" width="1000">

## 📦 Installation

```bash
npm install strapi-plugin-csv-exporter
```

## 🚀 Quick Start

1. **Install the plugin**

2. **Enable the plugin** in your `config/plugins.ts`:

```javascript
module.exports = {
  'csv-exporter': {
    enabled: true,
  },
};
```

3. **Set up your exports** in the Admin Panel under **Settings → CSV Exporter** (see [Settings page](#settings-page)), in `config/csv-exporter.ts`, or in both:

```javascript
// for strapi tsconfig
//  "module": "CommonJS",
//  "moduleResolution": "Node",
// use
//
// import type { CSVExporterPlugin } from "strapi-plugin-csv-exporter/dist/server/src";
//
// for
//  "module": "Node16",
//  "moduleResolution": "Node16",
import type { CSVExporterPlugin } from "strapi-plugin-csv-exporter/strapi-server";

module.exports = (): CSVExporterPlugin => ({
  // Content type specific configurations
  config: {
    // Configuration for articles content type
    'api::article.article': {
      // Label shown in the dropdown
      dropdownLabel: 'Published articles',

      // Columns to export
      columns: ['title', 'createdAt'],

      // Relations & components as column (optional)
      // A single configured column is exported under the relation's own name (e.g. "author").
      // Configuring multiple columns splits them into one cell per column (e.g. "author:name", "author:id").
      // Multiple related records are combined into comma-separated lists (e.g. "author:name": "John, Jane", "author:id": "1, 2").
      // Lists preserve record order; missing values leave empty positions.
      // Nested relations are also exported under their own name. If that name is already taken by another
      // column or relation, the full path is used instead (e.g. "author:image").
      relation: {
        author: {
          column: ['name', 'id'],
        }
      },

      // Write one row per entry of a repeatable component or to-many relation instead of joining them (optional).
      // See "One row per entry" below
      expand: undefined, // default, e.g. 'author'

      // Default column order (optional). Accepts columns, relations, template and custom columns by the name they are exported under.
      // A relation with multiple columns can be placed as a whole ("author") or per column ("author:name").
      // Columns that are not listed are added at the end.
      order: ['title', 'author', 'createdAt'],

      // Filters to apply to the query (optional)
      filter: {
        title: {
          $contains: 'Hello',
        },
      },

      // Status (draft or published, optional)
      status: 'published', // defaults to draft if not provided

      // Columns built from text and fields (optional). See "Template columns" below
      templateColumns: {
        'Headline': '{title} by {author.name ?? "unknown"}',
      },

      // Custom columns to add to the table
      customColumns: {
        'customColumnName': { // This will be used as collumn title
          // item contains the element containing all columns and relations to build a custom column
          column: (item) => `custom string result with id: ${item.id}`
        }
      }

    },
  },
  // Optional: Fields to globally ignore in exports
  ignore: [], // default
  // Optional: Exclude fields marked `private: true` in the schema from exports, including those of relations & components.
  // Password fields are always excluded regardless of this setting
  excludePrivateFields: false, // default
  // Optional: Global date formatting for all fields that are a valid ISO Date
  dateFormat: 'dd.MM.yyyy HH:mm', // default
  // Optional: Formatting for date-only fields
  dateOnlyFormat: 'dd.MM.yyyy', // default
  // Optional: Formatting for time-only fields
  timeFormat: 'HH:mm', // default
  // Optional: Set a *global* IANA time zone identifier or UTC offset (e.g. 'Europe/Berlin' or '+02:00'). Per default, the current timezone of the client will be used to format timestamps. If no timezone can be determined, default will be UTC+00:00)
  timeZone: '+00:00', // default
  // Optional: Protect against CSV injection by prefixing values that a spreadsheet would
  // evaluate as a formula (values starting with =, +, -, @, tab or CR) with a single quote.
  // Plain numbers (-5, +3.2) are left untouched
  escapeFormulas: true, // default
  // Optional: Prefix the file with a UTF-8 byte order mark, to not assume
  // local ANSI code page and mangle umlauts, accents and other non-ASCII characters
  bom: true, // default
  // Optional: How many rows are fetched per database round trip while exporting
  batchSize: 500, // default
  // Optional: Hard cap on exported rows. Unlimited when not set
  maxRows: undefined, // default
  // Optional: Set to false to only use this file. Hides the settings page and ignores everything saved there
  settingsPage: true, // default
});
```

4. **Build and restart** your Strapi application

5. **Add Permission** Enable your users to use the plugin in the permissions settings

### One row per entry

Repeatable components and to-many relations are joined into one cell by default. Set `expand` to write a row for each of its entries instead:

```javascript
'api::crime.crime': {
  columns: ['identifier', 'date'],
  relation: {
    victims: {
      column: ['name', 'age'],
      relation: {
        weapon: {
          column: ['name'],
        },
      },
    },
  },
  expand: 'victims',
},
```

| Identifier | Date       | Victims:name | Victims:age | Weapon |
| ---------- | ---------- | ------------ | ----------- | ------ |
| 001        | 03.08.2026 | victim-a     | 31          | knife  |
| 001        | 03.08.2026 | victim-b     | 44          | fists  |

- Without any entries, one row with empty cells is written
- Custom columns are called once per row, with `item.victims` as the single entry, or `null` if there is none
- The preview shows how many rows the source entries on this page produce. In this example, **2 rows from 1 entry** means both victims belong to the same crime. **Source entries per page** controls how many crimes to load.

### Several exports per content type

The key of an entry is its content type by default. To offer another export of the same type, add an entry under a name of your choice and set its `uid`:

```javascript
config: {
  'api::article.article': {
    columns: ['title', 'createdAt'],
  },
  'articles-seo': {
    uid: 'api::article.article',
    dropdownLabel: 'Articles (SEO)', // defaults to the name, here "articles-seo"
    columns: ['title', 'slug'],
  },
},
```

### Template columns

A template column combines text and fields in one cell. Unlike custom columns they need no function, so they can also be created in the Admin Panel:

```javascript
templateColumns: {
  'Headline': '{title} by {author.name ?? "unknown"}',
},
```

- `{title}` is a field, `{author.name}` a field of a relation or component
- `{author.name ?? "unknown"}` uses the text if the field is empty
- `\{` writes a plain brace (`\\{` inside a JavaScript string)
- Several related entries are joined with a comma, or written one per row with `expand`
- The fields do not have to be exported themselves
- The column is left out for users who may not read one of its fields

### Settings page

Open **Settings → CSV Exporter** to search exports by name or content type. Each row shows the number of columns and where the export was defined. Choose **Preview** to check the data or **Edit** to change the saved export.

1. Select **Create export**, choose a content type and give the export a name. If the content type uses Draft & Publish, choose which version to export.
2. In **Available fields**, select at least one field from the content type itself. Search or open a relation or component to add nested fields.
3. Check the headers in **CSV columns**. Drag rows or use the arrows to change their order. Choose **Add template column** to combine text and fields. For lists, **One row per** controls whether each item gets its own row.
4. Choose **Create export** to save. Changes take effect immediately.

The **…** menu lets you duplicate an export, delete one created in the admin panel or **Reset to config file** to discard edits to a code-defined export. Edits override the editable settings in `config/csv-exporter.ts`. Filters and custom column functions always come from the file and are left out of duplicates.

Under **File settings**, choose a date and time preset or enter your own formats, check the examples, set a time zone and configure the UTF-8 byte order mark. Select **Restore defaults** and then **Save settings** to revert to the configured defaults.

Strapi stores these changes in the database. Deploying your code does not copy them between environments. If a field is removed from the content type, update the affected export before using it again. Set `settingsPage: false` to hide the settings page and ignore saved changes.

## 🔒 Permissions

For a user to export a collection set up the following permissions:

1. **CSV Exporter → Usage** permission, which grants access to the plugin itself
2. **Content Manager read** permissions are applied like in the list and edit views

To let a role use the settings page, enable **Settings → CSV Exporter → Manage exports**. Super admins have it by default.

## 🖥️ Usage

1. Open **CSV Exporter** in the sidebar and select a saved export. For localized content, choose a locale.
2. Review the data in **Preview**. To change just this download, open **Customize columns**. Drag rows or use the arrows to reorder them. Select **×** to remove a column and **+** beside its name to restore it. **Reset columns** restores the saved selection and order.
3. Select **Download CSV** to export all matching entries across all pages, up to `maxRows` if set.

To change the saved configuration for everyone, open **Manage exports** and choose **Edit** beside the export.

The file is named `{content-type}-export-{dd_MM_yyyy_HH_mm}.csv`, e.g. `article-export-03_08_2026_14_30.csv`. Exports with their own name use their label instead, e.g. `articles-seo-export-03_08_2026_14_30.csv`.

## 📄 License

This project is licensed under the MIT License — see the [LICENSE](LICENSE.md) file for details.
