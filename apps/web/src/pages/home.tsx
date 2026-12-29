import { useQuery } from '@apollo/client/react';
import { useEffect } from 'react';
import { Link } from 'react-router';
import { ErrorNote, Loading } from '@/components/common';
import { Doors } from '@/components/doors';
import { Button } from '@/components/ui/button';
import { graphql } from '@/gql';
import { bathrooms, bedrooms, usd } from '@/lib/format';

const AvailableUnits = graphql(`
  query AvailableUnits {
    availableUnits {
      id
      label
      propertyName
      address
      bedrooms
      bathrooms
      rent
      deposit
      property {
        id
        applicationFee
      }
    }
  }
`);

export function HomePage() {
  const { data, error, loading } = useQuery(AvailableUnits);
  useEffect(() => {
    document.title = 'MEKONE, Property Management';
  }, []);
  const units = data?.availableUnits ?? [];
  return (
    <div className="grid gap-14">
      <section className="grid items-end gap-10 md:grid-cols-[1fr_1.1fr]">
        <div className="grid gap-4">
          <h1>Four doors between you and your next home</h1>
          <p className="max-w-[52ch] text-lg">
            Apply, sign, move in and, one day, move out. Each step happens here, and you always know which door is open.
          </p>
        </div>
        <Doors current={0} />
      </section>
      <section className="grid gap-2">
        <h2>Available now</h2>
        <ErrorNote error={error?.message} />
        {loading && !data && <Loading />}
        {data && units.length === 0 && <p>Every unit is taken right now. New listings appear here first.</p>}
        <ul>
          {units.map((u) => (
            <li
              key={u.id}
              className="grid gap-x-6 gap-y-2 border-t py-5 sm:grid-cols-[1.5fr_1fr_1fr_auto] sm:items-center"
            >
              <div>
                <h3 className="text-lg">
                  {u.label}, {u.propertyName}
                </h3>
                <p className="text-muted-foreground">{u.address}</p>
              </div>
              <p>
                {bedrooms(u.bedrooms)}, {bathrooms(u.bathrooms)}
              </p>
              <div>
                <p className="text-lg font-bold">{usd(u.rent)} a month</p>
                <p className="text-sm text-muted-foreground">
                  {usd(u.deposit)} deposit, {usd(u.property.applicationFee)} application fee
                </p>
              </div>
              <Button asChild>
                <Link to={`/apply/${u.id}`} aria-label={`Apply for ${u.label}, ${u.propertyName}`}>
                  Apply
                </Link>
              </Button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
