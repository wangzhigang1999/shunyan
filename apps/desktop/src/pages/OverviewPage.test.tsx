import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderApp } from "../test/render";

describe("Voltip 百炼极简版 v3 Desktop UI", () => {
  it("renders single-screen overview with usage KPIs, navigates across tabs and settings panes", async () => {
    const user = userEvent.setup();
    renderApp({ path: "/" });

    expect(await screen.findByTestId("page-overview")).toBeInTheDocument();
    expect(screen.getByTestId("usage-kpis")).toBeInTheDocument();
    expect(screen.getByText("本月预估费用")).toBeInTheDocument();
    expect(screen.getByText("今日预估费用")).toBeInTheDocument();
    expect(screen.getByText("近 7 天")).toBeInTheDocument();
    expect(screen.getByText("本月模型明细")).toBeInTheDocument();

    await user.click(screen.getByTestId("nav-history"));
    expect(await screen.findByTestId("page-history")).toBeInTheDocument();

    await user.click(screen.getByTestId("nav-settings"));
    expect(await screen.findByTestId("page-settings")).toBeInTheDocument();
    await user.click(screen.getByTestId("settings-tab-appearance"));
    expect(screen.getByText("录音悬浮胶囊")).toBeInTheDocument();
    await user.click(screen.getByTestId("settings-tab-dictation"));
    expect(screen.getByText("触发按键")).toBeInTheDocument();
  });
});
