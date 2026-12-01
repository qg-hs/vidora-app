## 📦 下载 Vidora

请选择与你电脑的系统和处理器匹配的安装包。

| 系统 / 处理器 | 安装包 |
| --- | --- |
| Windows · Intel / AMD（x64） | [下载 Windows x64 EXE]({{downloadBase}}/Vidora_{{version}}_x64-setup.exe) |
| Windows · ARM64（如骁龙） | [下载 Windows ARM64 EXE]({{downloadBase}}/Vidora_{{version}}_arm64-setup.exe) |
| macOS · Apple 芯片（M 系列） | [下载 Apple Silicon DMG]({{downloadBase}}/Vidora_{{version}}_aarch64.dmg) |
| macOS · Intel 芯片 | [下载 Intel Mac DMG]({{downloadBase}}/Vidora_{{version}}_x64.dmg) |
| Linux · Intel / AMD（x64） | [下载 Linux x64 DEB]({{downloadBase}}/Vidora_{{version}}_amd64.deb) |
| Linux · Intel / AMD（x64） | [下载 Linux x64 AppImage]({{downloadBase}}/Vidora_{{version}}_amd64.AppImage) |
| Linux · ARM64 | [下载 Linux ARM64 DEB]({{downloadBase}}/Vidora_{{version}}_arm64.deb) |
| Linux · ARM64 | [下载 Linux ARM64 AppImage]({{downloadBase}}/Vidora_{{version}}_aarch64.AppImage) |

> 手动安装请使用上表。`latest.json`、`.sig` 和 `.app.tar.gz` 由应用更新流程使用，不是手动安装包。可用 [`SHA256SUMS`]({{downloadBase}}/SHA256SUMS)核对下载文件。

## 🛠 安装方法

- **Windows**：运行下载的 `.exe`，按安装向导操作。安装程序未做 Windows 代码签名，遇到安全提示请先核对下载来源。
- **macOS 14 或更新版本**：打开 `.dmg`，把 Vidora 拖到「应用程序」，再从该目录启动。应用采用 ad-hoc 签名，未经过 Apple 公证。
- **Linux · DEB**：Debian、Ubuntu 用户可在下载目录运行 `sudo apt install ./Vidora_{{version}}_amd64.deb`，ARM64 用户把文件名换成 `Vidora_{{version}}_arm64.deb`。
- **Linux · AppImage**：给下载文件添加执行权限后启动，例如 `chmod +x ./Vidora_{{version}}_amd64.AppImage`，然后运行 `./Vidora_{{version}}_amd64.AppImage`。ARM64 用户请使用 `aarch64.AppImage` 对应的完整文件名。
