#pragma once
// Modified by CrossMac Contributors (2026): treat missing out-of-root vms.toml paths on mounted drives as stale.
#include <cwchar>
#include <filesystem>
#include <fstream>
#include <string>
#include <system_error>

namespace wsm::runtime {
// Legacy installations use reims-ctl's shared registry. New installations get a registry
// under their own root, persisted by the directory so it survives the VM being created.
inline bool should_isolate_reims_registry(const std::filesystem::path& root) {
    std::error_code ec;
    const auto registry = root / "runtime" / "config" / "reims-ctl";
    if (std::filesystem::is_directory(registry, ec)) return true;
    ec.clear();
    return !std::filesystem::exists(root / "runtime" / "reims-ctl" / "vms" / "wsm-default" / "vm.toml", ec) && !ec;
}

// reims-ctl's list (vms.toml) names `vm` at `vm_dir` whose vm.toml is gone, or at another path
// on a mounted drive that no longer exists (for example an uninstalled standalone WSM folder).
// Existing out-of-root folders and unmounted external drives are never treated as stale.
inline bool registration_is_stale(const std::filesystem::path& registry, const std::string& vm,
                                  const std::filesystem::path& vm_dir) {
    namespace fs = std::filesystem;
    std::error_code ec;
    if (fs::exists(vm_dir / "vm.toml", ec) || ec) return false;
    if (!fs::is_directory(vm_dir.parent_path(), ec)) return false;
    std::ifstream in(registry, std::ios::binary);
    std::string line, name, dir;
    auto matches = [&] {
        if (name != vm || dir.empty()) return false;
        const fs::path reg_path = fs::path(std::u8string(dir.begin(), dir.end())).lexically_normal();
        const fs::path target_path = vm_dir.lexically_normal();
        if (_wcsicmp(reg_path.c_str(), target_path.c_str()) == 0) return true;
        std::error_code root_ec;
        const fs::path root_path = reg_path.root_path();
        if (root_path.empty() || !fs::exists(root_path, root_ec) || root_ec) return false;
        std::error_code exists_ec;
        const bool dir_exists = fs::exists(reg_path, exists_ec);
        if (exists_ec) return false;
        if (dir_exists) return false;
        std::error_code toml_ec;
        return !fs::exists(reg_path / "vm.toml", toml_ec) && !toml_ec;
    };
    // The quoted value of `key = "..."` or `key = '...'`, the two ways reims-ctl writes one.
    auto value = [&line](const char* key) {
        std::string out;
        if (line.rfind(std::string(key) + " = ", 0) != 0) return out;
        const size_t open = line.find_first_of("\"'");
        const size_t close = open == std::string::npos ? open : line.find_last_of(line[open]);
        if (close == std::string::npos || close == open) return out;
        out = line.substr(open + 1, close - open - 1);
        if (line[open] == '"')
            for (size_t i = 0; (i = out.find("\\\\", i)) != std::string::npos; ++i) out.erase(i, 1);
        return out;
    };
    while (std::getline(in, line)) {
        if (line.rfind("[[vm]]", 0) == 0) {
            if (matches()) return true;
            name.clear(); dir.clear();
        } else if (auto v = value("name"); !v.empty()) name = v;
        else if (auto d = value("dir"); !d.empty()) dir = d;
    }
    return matches();
}

// Moves what is left of a VM without its vm.toml out of the way: reims-ctl only creates a VM in an
// empty folder. Nothing is deleted (a disk.qcow2 in there can still hold someone's macOS).
// True when the folder is free; `kept` names the moved one, if there was anything to move.
inline bool set_aside_broken_vm(const std::filesystem::path& vm_dir, std::filesystem::path& kept) {
    namespace fs = std::filesystem;
    std::error_code ec;
    kept.clear();
    if (fs::exists(vm_dir / "vm.toml", ec) || ec) return false;
    if (!fs::exists(vm_dir, ec)) return !ec;
    if (fs::is_empty(vm_dir, ec)) return true;
    if (ec) return false;
    for (int i = 1; i < 100; ++i) {
        fs::path to = vm_dir;
        to += ".old-" + std::to_string(i);
        if (fs::exists(to, ec) || ec) continue;
        fs::rename(vm_dir, to, ec);
        if (ec) return false;
        kept = to;
        return true;
    }
    return false;
}
}
