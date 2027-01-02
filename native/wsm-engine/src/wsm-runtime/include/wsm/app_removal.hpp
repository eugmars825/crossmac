#pragma once

#include <algorithm>
#include <cctype>
#include <filesystem>
#include <fstream>
#include <set>
#include <string>
#include <vector>

namespace wsm::runtime {

struct PendingGuestRemoval {
    std::string id;
    std::string bundle_path;
};

namespace detail {

inline std::string ascii_lower(std::string s) {
    for (char& c : s) {
        c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
    }
    return s;
}

inline std::string trim_copy(std::string s) {
    while (!s.empty() && (s.back() == '\r' || s.back() == '\n' || s.back() == ' ' || s.back() == '\t')) {
        s.pop_back();
    }
    size_t start = 0;
    while (start < s.size() && (s[start] == ' ' || s[start] == '\t' || s[start] == '\r' || s[start] == '\n')) {
        ++start;
    }
    return s.substr(start);
}

inline bool ends_with_ci(const std::string& value, const std::string& suffix) {
    if (value.size() < suffix.size()) return false;
    const std::string tail = value.substr(value.size() - suffix.size());
    return ascii_lower(tail) == ascii_lower(suffix);
}

inline std::vector<std::string> load_unique_lines(const std::string& file_path) {
    std::vector<std::string> lines;
    std::set<std::string> seen;
    std::ifstream in(file_path);
    for (std::string line; std::getline(in, line);) {
        std::string trimmed = trim_copy(line);
        if (trimmed.empty()) continue;
        if (seen.insert(trimmed).second) {
            lines.push_back(std::move(trimmed));
        }
    }
    return lines;
}

inline void save_lines(const std::string& file_path, const std::vector<std::string>& lines) {
    std::error_code ec;
    const std::filesystem::path p(file_path);
    if (lines.empty()) {
        std::filesystem::remove(p, ec);
        return;
    }
    if (p.has_parent_path()) {
        std::filesystem::create_directories(p.parent_path(), ec);
    }
    std::ofstream out(p, std::ios::trunc);
    if (!out.is_open()) return;
    for (const auto& line : lines) {
        out << line << "\n";
    }
}

}  // namespace detail

inline bool is_apple_system_bundle_id(const std::string& id) {
    const std::string lower = detail::ascii_lower(detail::trim_copy(id));
    return lower.rfind("com.apple.", 0) == 0;
}

inline bool is_removable_guest_bundle(const std::string& id, const std::string& bundle_path) {
    const std::string clean_id = detail::trim_copy(id);
    if (clean_id.empty() || is_apple_system_bundle_id(clean_id)) return false;

    const std::string clean_path = bundle_path;
    constexpr const char* kPrefix = "/Applications/";
    constexpr size_t kPrefixLen = 14;
    if (clean_path.size() <= 18) return false;
    if (clean_path.rfind(kPrefix, 0) != 0) return false;
    if (!detail::ends_with_ci(clean_path, ".app")) return false;
    if (detail::ascii_lower(clean_path) == "/applications/safari.app") return false;
    if (clean_path.find("..") != std::string::npos) return false;

    for (char c : clean_path) {
        switch (c) {
            case '\'':
            case '\r':
            case '\n':
            case '\0':
            case '$':
            case '`':
            case ';':
            case '|':
            case '&':
            case '\\':
                return false;
            default:
                break;
        }
    }

    const std::string rel = clean_path.substr(kPrefixLen);
    if (rel.empty() || rel.front() == '/' || rel.back() == '/') return false;
    if (rel.find("//") != std::string::npos) return false;

    const size_t slash_count = static_cast<size_t>(std::count(rel.begin(), rel.end(), '/'));
    if (slash_count > 1) return false;
    if (slash_count == 1) {
        const size_t pos = rel.find('/');
        if (pos == 0 || pos + 1 >= rel.size()) return false;
        const std::string parent = rel.substr(0, pos);
        if (parent == "." || parent == "..") return false;
    }

    return true;
}

inline std::string build_guest_remove_command(const std::string& bundle_path) {
    return "pkill -f '" + bundle_path + "/Contents/MacOS/' >/dev/null 2>&1; sudo -n rm -rf '" +
           bundle_path + "' && [ ! -d '" + bundle_path + "' ]";
}

inline std::vector<PendingGuestRemoval> load_pending_guest_removals(const std::string& file_path) {
    std::vector<PendingGuestRemoval> items;
    std::set<std::string> seen_ids;
    std::set<std::string> seen_paths;
    std::ifstream in(file_path);
    for (std::string line; std::getline(in, line);) {
        const std::string clean = detail::trim_copy(line);
        if (clean.empty()) continue;
        const size_t bar = clean.find('|');
        if (bar == std::string::npos) continue;
        const std::string id = detail::trim_copy(clean.substr(0, bar));
        const std::string bundle_path = clean.substr(bar + 1);
        if (!is_removable_guest_bundle(id, bundle_path)) continue;
        const std::string id_key = detail::ascii_lower(id);
        if (seen_ids.count(id_key) || seen_paths.count(bundle_path)) continue;
        seen_ids.insert(id_key);
        seen_paths.insert(bundle_path);
        items.push_back(PendingGuestRemoval{id, bundle_path});
    }
    return items;
}

inline void save_pending_guest_removals(const std::string& file_path,
                                        const std::vector<PendingGuestRemoval>& items) {
    std::vector<std::string> lines;
    lines.reserve(items.size());
    for (const auto& item : items) {
        if (!is_removable_guest_bundle(item.id, item.bundle_path)) continue;
        lines.push_back(item.id + "|" + item.bundle_path);
    }
    detail::save_lines(file_path, lines);
}

inline bool queue_pending_guest_removal(const std::string& file_path,
                                        const std::string& id,
                                        const std::string& bundle_path) {
    const std::string clean_id = detail::trim_copy(id);
    if (!is_removable_guest_bundle(clean_id, bundle_path)) return false;
    auto items = load_pending_guest_removals(file_path);
    const std::string id_key = detail::ascii_lower(clean_id);
    for (const auto& existing : items) {
        if (detail::ascii_lower(existing.id) == id_key && existing.bundle_path == bundle_path) {
            return true;
        }
    }
    items.erase(std::remove_if(items.begin(), items.end(), [&](const PendingGuestRemoval& item) {
                    return detail::ascii_lower(item.id) == id_key || item.bundle_path == bundle_path;
                }),
                items.end());
    items.push_back(PendingGuestRemoval{clean_id, bundle_path});
    save_pending_guest_removals(file_path, items);
    return true;
}

inline bool clear_pending_guest_removal(const std::string& file_path,
                                        const std::string& id,
                                        const std::string& bundle_path) {
    const std::string clean_id = detail::ascii_lower(detail::trim_copy(id));
    auto items = load_pending_guest_removals(file_path);
    const size_t before = items.size();
    items.erase(std::remove_if(items.begin(), items.end(), [&](const PendingGuestRemoval& item) {
                    return (!clean_id.empty() && detail::ascii_lower(item.id) == clean_id) ||
                           (!bundle_path.empty() && item.bundle_path == bundle_path);
                }),
                items.end());
    if (items.size() == before) return false;
    save_pending_guest_removals(file_path, items);
    return true;
}

inline bool add_hidden_app_id(const std::string& hidden_file, const std::string& id) {
    const std::string clean_id = detail::trim_copy(id);
    if (clean_id.empty()) return false;
    const std::string key = detail::ascii_lower(clean_id);
    auto lines = detail::load_unique_lines(hidden_file);
    for (const auto& line : lines) {
        if (detail::ascii_lower(line) == key) return false;
    }
    lines.push_back(clean_id);
    detail::save_lines(hidden_file, lines);
    return true;
}

inline bool remove_hidden_app_id(const std::string& hidden_file, const std::string& id) {
    const std::string clean_id = detail::ascii_lower(detail::trim_copy(id));
    if (clean_id.empty()) return false;
    auto lines = detail::load_unique_lines(hidden_file);
    const size_t before = lines.size();
    lines.erase(std::remove_if(lines.begin(), lines.end(), [&](const std::string& line) {
                    return detail::ascii_lower(line) == clean_id;
                }),
                lines.end());
    if (lines.size() == before) return false;
    detail::save_lines(hidden_file, lines);
    return true;
}

}  // namespace wsm::runtime
