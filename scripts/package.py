import json
import os
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MANIFEST_PATH = os.path.join(ROOT, "manifest.json")


def main():
    with open(MANIFEST_PATH, "r", encoding="utf-8") as f:
        manifest = json.load(f)

    version = manifest.get("version", "1.0.0")
    dist_dir = os.path.join(ROOT, "dist")
    os.makedirs(dist_dir, exist_ok=True)
    zip_path = os.path.join(dist_dir, f"leetcode-to-github-v{version}.zip")

    include_files = ["manifest.json"]
    include_dirs = ["icons", "src"]

    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for rel in include_files:
            full = os.path.join(ROOT, rel)
            if os.path.isfile(full):
                zf.write(full, rel)

        for folder in include_dirs:
            folder_path = os.path.join(ROOT, folder)
            for dirpath, _, filenames in os.walk(folder_path):
                for name in sorted(filenames):
                    full = os.path.join(dirpath, name)
                    rel = os.path.relpath(full, ROOT).replace("\\", "/")
                    zf.write(full, rel)

    print(f"Created Chrome Web Store package: {zip_path}")


if __name__ == "__main__":
    main()
