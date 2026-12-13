/**
 * Component tests for RestaurantDetails — the categorisation header: cuisine, price, feature tags, website.
 * Type: component (RTL render; useRestaurant and useAuth mocked, ReservationCreateModal stubbed).
 * Oracle: design 2026-12-12-restaurant-detail.md §1a (cuisine = tags in category `cuisine`, joined with " · ";
 *   priceLevel 1–4 shown as €–€€€€; feature tags as chips; missing label falls back to the raw key;
 *   website is an external link, omitted when null). Label wording from the agreed mockup.
 * Not yet covered: booking click flows, loading and error views.
 */
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";
import { TAG_CATEGORIES } from "@/constants";
import i18n from "@/lib/i18n";
import { useAuth } from "@/features/auth/useAuth";
import RestaurantDetails from "@/features/restaurants/pages/RestaurantDetails";
import { useRestaurant } from "@/features/restaurants/queries";
import type { Restaurant } from "@/types/api";
import { createQuerySuccessResult, createTestRestaurant } from "@/tests/fixtures/builders";

vi.mock("@/features/restaurants/queries", () => ({
  useRestaurant: vi.fn(),
}));

vi.mock("@/features/auth/useAuth", () => ({
  useAuth: vi.fn(),
}));

// The modal pulls in mutation hooks and a form; this page test only cares about the header.
vi.mock("@/features/reservations/components/ReservationCreateModal", () => ({
  ReservationCreateModal: () => null,
}));

const TAGGED: Partial<Restaurant> = {
  priceLevel: 3,
  website: "https://example.com/ocean-view",
  tags: [
    { key: "greek", category: TAG_CATEGORIES.CUISINE },
    { key: "seafood", category: TAG_CATEGORIES.CUISINE },
    { key: "family_friendly", category: TAG_CATEGORIES.FEATURE },
    { key: "sea_view", category: TAG_CATEGORIES.FEATURE },
  ],
};

function renderPage(overrides: Partial<Restaurant> = {}): void {
  vi.mocked(useRestaurant).mockReturnValue(
    createQuerySuccessResult(createTestRestaurant(overrides))
  );
  render(
    <MemoryRouter>
      <RestaurantDetails />
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.mocked(useAuth).mockReturnValue({
    currentUser: undefined,
    isLoadingUser: false,
    loginAsync: vi.fn(),
    isLoggingIn: false,
    signupAsync: vi.fn(),
    logoutAsync: vi.fn(),
    isLoggingOut: false,
  });
});

afterEach(async () => {
  await i18n.changeLanguage("en");
});

describe("RestaurantDetails categorisation", () => {
  it("shows the cuisine labels joined with a middle dot", () => {
    renderPage(TAGGED);
    expect(screen.getByText("Greek · Seafood")).toBeInTheDocument();
  });

  it("shows one € per price level, with an accessible label", () => {
    renderPage(TAGGED);
    expect(screen.getByRole("img", { name: "Price level 3 of 4" })).toHaveTextContent(/^€€€$/);
  });

  it("shows the feature tags as chips", () => {
    renderPage(TAGGED);
    expect(screen.getByText("Family-friendly")).toBeInTheDocument();
    expect(screen.getByText("Sea view")).toBeInTheDocument();
  });

  it("links the website in a new tab without leaking the opener", () => {
    renderPage(TAGGED);
    const link = screen.getByRole("link", { name: /example\.com\/ocean-view/ });
    expect(link).toHaveAttribute("href", "https://example.com/ocean-view");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("shows no price, website link or cuisine line when the data is missing", () => {
    renderPage();
    expect(screen.queryByText(/€/)).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByText(/·/)).not.toBeInTheDocument();
  });

  it("falls back to the raw key when a tag has no label", () => {
    renderPage({
      tags: [
        { key: "peruvian", category: TAG_CATEGORIES.CUISINE },
        { key: "rooftop", category: TAG_CATEGORIES.FEATURE },
      ],
    });
    expect(screen.getByText("peruvian")).toBeInTheDocument();
    expect(screen.getByText("rooftop")).toBeInTheDocument();
  });

  it("translates the labels in Greek", async () => {
    await i18n.changeLanguage("el");
    renderPage(TAGGED);
    expect(screen.getByText("Ελληνική · Θαλασσινά")).toBeInTheDocument();
    expect(screen.getByText("Θέα στη θάλασσα")).toBeInTheDocument();
  });
});
