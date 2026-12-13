/**
 * Component tests for RestaurantCard — the cuisine and price line.
 * Type: component (RTL render, prop-driven).
 * Oracle: design 2026-12-12-restaurant-detail.md §1a (the list card shows cuisine + price).
 * Not yet covered: logo image, capacity line, details link.
 */
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { TAG_CATEGORIES } from "@/constants";
import { RestaurantCard } from "@/features/restaurants/components/RestaurantCard";
import type { Restaurant } from "@/types/api";
import { createTestRestaurant } from "@/tests/fixtures/builders";

function renderCard(overrides: Partial<Restaurant> = {}): void {
  render(
    <MemoryRouter>
      <RestaurantCard restaurant={createTestRestaurant(overrides)} />
    </MemoryRouter>
  );
}

describe("RestaurantCard categorisation", () => {
  it("shows cuisine and price, and leaves feature tags to the detail page", () => {
    renderCard({
      priceLevel: 2,
      tags: [
        { key: "italian", category: TAG_CATEGORIES.CUISINE },
        { key: "parking", category: TAG_CATEGORIES.FEATURE },
      ],
    });
    expect(screen.getByText("Italian")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Price level 2 of 4" })).toHaveTextContent(/^€€$/);
    expect(screen.queryByText("Parking")).not.toBeInTheDocument();
  });

  it("shows no cuisine or price when the restaurant has neither", () => {
    renderCard();
    expect(screen.queryByRole("img", { name: /price level/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/€/)).not.toBeInTheDocument();
  });
});
