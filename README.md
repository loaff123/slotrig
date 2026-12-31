# SlotRig

[Try SlotRig / 在线体验](https://loaff123.github.io/slotrig/)

Add a wash light between two fixtures and either neighbour could move. In the **Club wash** example there are 26 equally good patches. Only Beam-1 has to move in every one. SlotRig finds the cheapest ordered patch, shows every optimal starting address for each fixture and writes a CSV change sheet.

## Try it

Run `node cli.mjs pars --csv` with Node 24. No install or network needed. The example uses the 3- and 7-channel modes of the SlimPAR 56. A guest fixture fits at channel 15 after moving two floor fixtures. Keeping Floor-L at 8 would move two harder-to-reach units instead. Layouts and effort weights are illustrative.

For the browser tool, serve the source directory with `python3 -m http.server 8000 --bind 127.0.0.1` and open [the local desk](http://127.0.0.1:8000/). The site archive works on a static host under any subpath. All planning runs in the browser. No show control or hardware access.

1. Select **Wash-A**, choose **1.065** and press **Pin start**. Wash-C now moves. There are 13 matching patches. Selecting a new pin replaces the previous one. Choices for different rows can be incompatible.
2. Select a fixture by its row or coloured channels. A dot marks a lock. **Forced** means every globally optimal patch moves it. The inspector tests the cost of keeping it. A higher price and a physical address conflict have different remedies.
3. Use **Edit rig** for a new job. Set universe count on line one, then reserved inclusive ranges such as `1-8 33-40` or `-` for none. Enter one fixture per line in required order. You can also paste a downloaded rig JSON. Save edits before reloading.
4. **Move sheet** exports the displayed witness with separate universe and channel fields. The must_move flag uses the global optimum set. **Result JSON** includes the original job, global result, pin and conditional result. An infeasible job displays the first failing row and earliest prefix, with CSV disabled.

## Input and checks

`node cli.mjs -` accepts one JSON job on standard input. `batch` accepts an array. Named cases are `demo`, `pars`, `split` and `clash`. Input addresses count continuously from 1. Display address 2.001 is input 513.

```sh
echo '{"universes":1,"blocked":[[1,3]],"fixtures":[{"id":"Key","width":7,"old":1,"weight":2,"lock":false,"zone":0}]}' | node cli.mjs - --csv
# Key,7,1,1,1,4,10,move,2,true
node --test test.mjs
python3 -B reference.py
taskset -c 0 node --max-old-space-size=192 benchmark.mjs > ../timings.json
```

All fields are required. Use 1–4 universes, 1–512 fixtures and up to 2,048 reserved ranges. Each unique ID starts with an ASCII letter and contains up to 24 ASCII letters, digits, underscores or hyphens. Width is 1–512 slots. Old 0 means new. Weight is 1–999 effort units per existing fixture moved. Lock fixes its old start. Zone 0 allows any universe, otherwise use the desired universe number. Use integers and a boolean lock. The line editor takes these six fields in the same order with 0 or 1 for lock.

## Scope

The selected order is a crew convention. Each fixture needs a contiguous span within a universe. Old spans must be valid, distinct and unchanged in width. New reservations can intersect old spans. No mirrored addressing, mode changes, split fixtures, routing costs or automatic discovery. Check physical modes, output mapping and cabling before making changes.

On 132 feasible synthetic revisions SlotRig cut aggregate effort by 19.7% against the best baseline by total effort. Greedy methods were faster. [Report, sources, limits and reproduction](REPORT.md) · [MIT](LICENSE)

## 简体中文

在一排灯具中间插入一台染色灯，左右两边都有可能需要改址。默认案例共有 26 个同等最优的方案，只有 Beam-1 在每个方案中都必须改址。SlotRig 按给定顺序分配地址，先最小化改址权重总和，再最小化原有灯具的起址偏移总和，并列出每台灯具在全部最优方案中的可选起址。

运行 `node cli.mjs pars --csv` 即可离线生成改址表。案例采用 SlimPAR 56 的 3 和 7 通道模式，灯位和权重为示例。若保留 Floor-L 原址，最小工作量将从 2 升至 10。用上面的 Python 命令启动静态服务，打开本地页面后点“简体中文”。也可以部署独立静态包。

- 选 Wash-A，将最优起址设为 1.065，点“指定起址”。此时 Wash-C 改址，仍有 13 套匹配方案。一次指定一个起址，多台灯具各自可选的地址未必能组合。统计与必改标记始终以全部最优方案为准。
- 在“编辑灯具”中首行写域数量（1–4），第二行写预留段（最多 2,048 段，含两端，无预留写 `-`）。后续每行按顺序填写编号、宽度、原址、改址权重、锁定和目标域。编号以英文字母开头，最多 24 位，可含数字、短横线和下划线。新灯原址为 0，权重 1–999，锁定写 1，未锁写 0，域不限写 0。输入采用连续编号，513 对应 2.001。
- 支持 1–512 台灯，每台独占同一域内连续的 1–512 个通道。原地址区间须合法且互不重叠，不能改变模式宽度。这里假定灯具顺序固定，不处理共享地址、跨域拆分、布线成本或自动发现。工具不控制硬件，改址前请核实实物模式、输出映射和接线。
- 改址表导出当前方案。无解时只显示最早可排前缀和首个失败行。刷新前请保存输入 JSON，之后可粘贴恢复。上文命令可复跑测试。132 个可行合成案例中，相比总工作量最低的基线，权重合计降低 19.7%，贪心方法耗时更短。详见[技术报告](REPORT.md)。
